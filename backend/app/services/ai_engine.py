"""
TensorFlow Digital Twin AI Engine
==================================
Provides unified AI inference over live vehicle telemetry + recent history:
- Subsystem health & RUL estimation (Battery, Motor, Controller, Braking)
- Rider behaviour classification (Eco / Safe / Aggressive) & efficiency
- Failure probability & maintenance window forecasting
- Anomaly & DTC diagnostic generation

Uses TensorFlow (tf.keras) when installed, with an identical NumPy forward-pass
fallback so environments without TensorFlow still run deterministically.
"""

from __future__ import annotations

import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np

try:
    import tensorflow as tf
    HAS_TENSORFLOW = True
except ImportError:  # pragma: no cover - fallback for lightweight local environments
    tf = None
    HAS_TENSORFLOW = False


_SUBSYSTEM_RUL_BASE_HOURS = {
    "battery": 3500.0,
    "motor": 5000.0,
    "controller": 6000.0,
    "braking": 1800.0,
}

_SUBSYSTEM_ACTIONS = {
    "battery": "Run cell-balancing & impedance check on 72V Li-Ion pack",
    "motor": "Inspect PMSM hub bearings, phase insulation, and stator cooling",
    "controller": "Check FOC inverter MOSFET thermal paste and CAN-FD bus integrity",
    "braking": "Inspect hydraulic brake pads, rotor wear, and regen calibration",
}


class TwinAIEngine:
    """TensorFlow-backed scoring engine for connected HEV Digital Twins."""

    def __init__(self) -> None:
        # Physics-informed stress weight matrix (10 normalized telemetry features -> 4 subsystem stresses)
        # Features: [batt_temp, low_soc, batt_curr, motor_temp, motor_rpm,
        #            motor_torque, ctrl_temp, brake_temp, brake_press, speed]
        self._stress_weights = np.array(
            [
                [0.42, 0.25, 0.28, 0.02, 0.00, 0.01, 0.02, 0.00, 0.00, 0.00],  # battery
                [0.02, 0.00, 0.08, 0.50, 0.18, 0.17, 0.03, 0.00, 0.00, 0.02],  # motor
                [0.04, 0.00, 0.22, 0.10, 0.04, 0.08, 0.50, 0.00, 0.00, 0.02],  # controller
                [0.00, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00, 0.45, 0.38, 0.17],  # braking
            ],
            dtype=np.float32,
        )
        self.backend_name = "tensorflow" if HAS_TENSORFLOW else "numpy-fallback"
        self._model = self._build_tf_model() if HAS_TENSORFLOW else None

    def _build_tf_model(self):
        """Load trained EV Keras health model or construct calibrated fallback network."""
        env_path = os.getenv("TWIN_MODEL_PATH", "").strip()
        default_path = Path(__file__).resolve().parents[1] / "models_weights" / "elespa_twin_health_net.keras"
        model_path = env_path if (env_path and os.path.exists(env_path)) else str(default_path)

        if os.path.exists(model_path):
            return tf.keras.models.load_model(model_path)

        inputs = tf.keras.Input(shape=(10,), name="telemetry_features")
        dense = tf.keras.layers.Dense(
            4,
            activation="sigmoid",
            use_bias=True,
            name="subsystem_stress_head",
        )
        outputs = dense(inputs)
        model = tf.keras.Model(inputs=inputs, outputs=outputs, name="elespa_twin_health_net")
        # Initialize deterministic calibrated weights (10x4) + bias (-2.2 -> low stress at nominal)
        kernel = self._stress_weights.T * 3.0
        bias = np.array([-2.2, -2.2, -2.2, -2.1], dtype=np.float32)
        dense.set_weights([kernel, bias])
        return model

    def _extract_features(self, telemetry: Dict[str, Any]) -> np.ndarray:
        """Normalize raw telemetry values into [0, 1+] stress features."""
        batt_temp = float(telemetry.get("battery_temperature") or 30.0)
        soc = float(telemetry.get("battery_soc") or 80.0)
        curr = abs(float(telemetry.get("battery_current") or 10.0))
        motor_temp = float(telemetry.get("motor_temperature") or 55.0)
        motor_rpm = float(telemetry.get("motor_rpm") or 1500.0)
        motor_torque = abs(float(telemetry.get("motor_torque") or 12.0))
        ctrl_temp = float(telemetry.get("controller_temperature") or 40.0)
        brake_temp = float(telemetry.get("brake_temperature") or 30.0)
        brake_press = float(telemetry.get("brake_pressure") or 0.0)
        speed = float(telemetry.get("speed") or 0.0)

        features = np.array(
            [
                max(0.0, (batt_temp - 25.0) / 35.0),
                max(0.0, (35.0 - soc) / 35.0),
                min(1.5, curr / 60.0),
                max(0.0, (motor_temp - 40.0) / 60.0),
                min(1.5, motor_rpm / 4500.0),
                min(1.5, motor_torque / 40.0),
                max(0.0, (ctrl_temp - 35.0) / 50.0),
                max(0.0, (brake_temp - 30.0) / 70.0),
                min(1.5, brake_press / 6.0),
                min(1.5, speed / 90.0),
            ],
            dtype=np.float32,
        )
        return features.reshape(1, -1)

    def _predict_stress(self, features: np.ndarray) -> np.ndarray:
        if self._model is not None:
            return self._model(features, training=False).numpy()[0]
        logits = np.dot(features[0], self._stress_weights.T * 3.0) + np.array([-2.2, -2.2, -2.2, -2.1])
        return 1.0 / (1.0 + np.exp(-logits))

    def evaluate_subsystems(
        self,
        telemetry: Dict[str, Any],
        previous_health: Optional[Dict[str, float]] = None,
    ) -> List[Dict[str, Any]]:
        """Compute current health, RUL, and degradation rate for all 4 subsystems."""
        features = self._extract_features(telemetry)
        stresses = self._predict_stress(features)
        prev = previous_health or {}

        subsystems = ["battery", "motor", "controller", "braking"]
        results: List[Dict[str, Any]] = []

        for idx, name in enumerate(subsystems):
            stress = float(stresses[idx])
            base_score = prev.get(name, 0.92 - idx * 0.03)
            # Instantaneous thermal/load-adjusted effective health bounded to [0.15, 0.99]
            penalty = max(0.0, stress - 0.15) * 0.35
            score = round(float(np.clip(base_score - penalty, 0.15, 0.99)), 4)
            deg_rate = round(0.00015 + stress * 0.0008, 6)
            rul_hours = round(_SUBSYSTEM_RUL_BASE_HOURS[name] * score * (1.0 - min(0.5, stress * 0.4)), 1)

            results.append(
                {
                    "subsystem_type": name,
                    "health_score": score,
                    "remaining_useful_life_hours": rul_hours,
                    "degradation_rate": deg_rate,
                    "confidence": 0.91 if HAS_TENSORFLOW else 0.87,
                    "source_system": f"TwinAI-{self.backend_name}",
                    "stress_index": round(stress, 4),
                }
            )
        return results

    def evaluate_rider_behaviour(
        self,
        telemetry: Dict[str, Any],
        recent_history: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Classify rider behaviour (Eco / Safe / Aggressive) from live & recent motion."""
        speeds = [float(r.get("speed") or 0.0) for r in recent_history[-10:]]
        brakes = [float(r.get("brake_pressure") or 0.0) for r in recent_history[-10:]]
        currents = [float(r.get("battery_current") or 0.0) for r in recent_history[-10:]]

        cur_speed = float(telemetry.get("speed") or 0.0)
        cur_brake = float(telemetry.get("brake_pressure") or 0.0)
        cur_curr = float(telemetry.get("battery_current") or 0.0)
        speeds.append(cur_speed)
        brakes.append(cur_brake)
        currents.append(cur_curr)

        harsh_brakes = sum(1 for b in brakes if b >= 3.0)
        rapid_accels = 0
        for i in range(1, len(speeds)):
            if speeds[i] - speeds[i - 1] >= 12.0:
                rapid_accels += 1

        avg_curr = float(np.mean([abs(c) for c in currents])) if currents else 10.0
        penalty = harsh_brakes * 8.0 + rapid_accels * 7.0 + max(0.0, avg_curr - 28.0) * 0.8
        score = round(float(np.clip(98.0 - penalty, 35.0, 99.0)), 1)

        if score >= 88.0 and avg_curr <= 20.0:
            classification = "Eco"
        elif score >= 70.0:
            classification = "Safe"
        else:
            classification = "Aggressive"

        efficiency = round(float(np.clip(94.0 - penalty * 0.55, 50.0, 98.0)), 1)

        return {
            "classification": classification,
            "behaviour_score": score,
            "energy_efficiency": efficiency,
            "harsh_braking_events": harsh_brakes,
            "rapid_accel_events": rapid_accels,
            "source_system": f"TwinAI-{self.backend_name}",
        }

    def forecast_maintenance(self, subsystems: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Derive failure probability & maintenance urgency per subsystem."""
        today = date.today()
        forecasts: List[Dict[str, Any]] = []

        for sub in subsystems:
            name = sub["subsystem_type"]
            health = sub["health_score"]
            rul_hours = sub.get("remaining_useful_life_hours") or 1000.0
            # Assume ~2.5 operational hours per day for commuter scooter fleet
            days_remaining = max(1, int(round(rul_hours / 2.5)))
            failure_prob = round(float(np.clip((1.0 - health) * 0.85, 0.01, 0.99)), 3)

            if health < 0.45 or days_remaining <= 7:
                urgency = "urgent"
            elif health < 0.65 or days_remaining <= 21:
                urgency = "soon"
            elif health < 0.80 or days_remaining <= 60:
                urgency = "watch"
            else:
                urgency = "ok"

            forecasts.append(
                {
                    "subsystem_type": name,
                    "failure_probability": failure_prob,
                    "predicted_failure_date": today + timedelta(days=days_remaining),
                    "days_remaining": days_remaining,
                    "urgency": urgency,
                    "recommended_action": _SUBSYSTEM_ACTIONS[name],
                    "source_system": f"TwinAI-{self.backend_name}",
                }
            )
        return forecasts

    def detect_diagnostics(self, telemetry: Dict[str, Any], subsystems: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Generate DTC-style diagnostics for abnormal temperatures, voltages, or health."""
        diagnostics: List[Dict[str, Any]] = []
        sub_map = {s["subsystem_type"]: s["health_score"] for s in subsystems}

        batt_temp = float(telemetry.get("battery_temperature") or 28.0)
        batt_soc = float(telemetry.get("battery_soc") or 80.0)
        motor_temp = float(telemetry.get("motor_temperature") or 40.0)
        ctrl_temp = float(telemetry.get("controller_temperature") or 35.0)
        brake_temp = float(telemetry.get("brake_temperature") or 30.0)

        if batt_temp > 45.0 or batt_soc < 15.0 or sub_map.get("battery", 1.0) < 0.55:
            diagnostics.append({
                "dtc_code": "P0A7F",
                "module": "BMS",
                "severity": "critical" if batt_temp > 52.0 else "warn",
                "description": f"Battery thermal/SOC anomaly (Temp: {batt_temp:.1f}°C, SOC: {batt_soc:.1f}%)",
                "recommendation": _SUBSYSTEM_ACTIONS["battery"],
                "status": "ACTIVE",
            })

        if motor_temp > 82.0 or sub_map.get("motor", 1.0) < 0.55:
            diagnostics.append({
                "dtc_code": "P0C73",
                "module": "MOTOR",
                "severity": "critical" if motor_temp > 95.0 else "warn",
                "description": f"PMSM hub motor temperature elevated ({motor_temp:.1f}°C)",
                "recommendation": _SUBSYSTEM_ACTIONS["motor"],
                "status": "ACTIVE",
            })

        if ctrl_temp > 72.0 or sub_map.get("controller", 1.0) < 0.55:
            diagnostics.append({
                "dtc_code": "P0A1F",
                "module": "ECU",
                "severity": "warn",
                "description": f"Inverter/ECU thermal threshold warning ({ctrl_temp:.1f}°C)",
                "recommendation": _SUBSYSTEM_ACTIONS["controller"],
                "status": "ACTIVE",
            })

        if brake_temp > 75.0 or sub_map.get("braking", 1.0) < 0.60:
            diagnostics.append({
                "dtc_code": "B1245",
                "module": "BRAKE",
                "severity": "warn",
                "description": f"Braking system wear/thermal advisory (Temp: {brake_temp:.1f}°C)",
                "recommendation": _SUBSYSTEM_ACTIONS["braking"],
                "status": "ACTIVE",
            })

        if not diagnostics:
            diagnostics.append({
                "dtc_code": "P0000",
                "module": "CAN",
                "severity": "pass",
                "description": "All powertrain & BMS subsystems operating within nominal tolerances",
                "recommendation": "Continue normal monitoring",
                "status": "PASS",
            })

        return diagnostics


ai_engine = TwinAIEngine()
