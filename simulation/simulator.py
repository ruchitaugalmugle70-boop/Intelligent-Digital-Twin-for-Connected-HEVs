"""
Vehicle Data Simulator
======================
Simulates a real HEV scooter sending telemetry data to the FastAPI backend.
Runs a realistic drive cycle: startup → cruise → acceleration → braking → idle → charging.

Usage:
    python simulation/simulator.py

Make sure the FastAPI backend is running before starting this script.
"""

import argparse
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

# Allow importing sibling real_ev_dataset helper regardless of working directory
_SIM_DIR = Path(__file__).resolve().parent
if str(_SIM_DIR) not in sys.path:
    sys.path.insert(0, str(_SIM_DIR))

from real_ev_dataset import load_real_ev_profile  # noqa: E402

# ─────────────────────────────────────────────────────────────
# Configuration
# ─────────────────────────────────────────────────────────────

BACKEND_URL = "http://localhost:8000"
INGEST_ENDPOINT = f"{BACKEND_URL}/telemetry/ingest"
SEND_INTERVAL_SECONDS = 3

VEHICLE_VIN = "EL-SCOOTER-001"
VEHICLE_ID = 1  # must match the registered vehicle in DB

# GPS circular route (Pune, India — 8 waypoints forming a loop)
GPS_ROUTE = [
    (18.5204, 73.8567),
    (18.5220, 73.8600),
    (18.5250, 73.8640),
    (18.5280, 73.8610),
    (18.5270, 73.8570),
    (18.5250, 73.8540),
    (18.5220, 73.8530),
    (18.5204, 73.8567),
]


# ─────────────────────────────────────────────────────────────
# Drive Cycle State Machine
# ─────────────────────────────────────────────────────────────

class DriveCycle:
    """
    Simulates a realistic HEV drive cycle with multiple phases.
    Each phase transitions automatically, looping forever.
    """

    PHASES = [
        {"name": "startup",      "duration": 6,   "target_speed": 25},
        {"name": "cruise_low",   "duration": 25,  "target_speed": 48},
        {"name": "acceleration", "duration": 15,  "target_speed": 78},
        {"name": "cruise_high",  "duration": 25,  "target_speed": 70},
        {"name": "braking",      "duration": 4,   "target_speed": 10},
        {"name": "idle",         "duration": 3,   "target_speed": 0},
        {"name": "charging",     "duration": 4,   "target_speed": 0},
    ]

    def __init__(self):
        self.phase_index = 0
        self.phase_elapsed = 0
        self.tick = 0

        # Vehicle state
        self.speed = 0.0
        self.motor_rpm = 0.0
        self.motor_torque = 0.0
        self.motor_temperature = 32.0
        self.battery_soc = 85.0
        self.battery_voltage = 72.0
        self.battery_current = 0.0
        self.battery_temperature = 28.0
        self.controller_temperature = 30.0
        self.brake_pressure = 0.0
        self.brake_temperature = 25.0
        self.odometer = 1250.0
        self.ambient_temperature = 32.0
        self.gps_index = 0
        self.is_charging = False

    def current_phase(self):
        return self.PHASES[self.phase_index]

    def advance(self):
        """Advance simulator by one tick (one send interval)."""
        self.tick += 1
        self.phase_elapsed += 1
        phase = self.current_phase()

        # Transition to next phase
        if self.phase_elapsed >= phase["duration"]:
            self.phase_elapsed = 0
            self.phase_index = (self.phase_index + 1) % len(self.PHASES)
            phase = self.current_phase()
            print(f"[SIM] Phase → {phase['name'].upper()}")

        target = phase["target_speed"]
        self.is_charging = phase["name"] == "charging"

        # ── Speed dynamics ──────────────────────────────────────
        if self.speed < target:
            self.speed = min(self.speed + random.uniform(2, 5), target)
        elif self.speed > target:
            self.speed = max(self.speed - random.uniform(3, 7), target)
        self.speed += random.uniform(-1, 1)
        self.speed = max(0.0, round(self.speed, 2))

        # ── Motor ───────────────────────────────────────────────
        self.motor_rpm = self.speed * 40 + random.uniform(-50, 50)
        self.motor_rpm = max(0.0, round(self.motor_rpm, 1))
        self.motor_torque = (self.speed / 100) * 35 + random.uniform(-2, 2)
        self.motor_torque = max(0.0, round(self.motor_torque, 2))

        # Motor temp rises under load, cools at idle
        if self.speed > 10:
            self.motor_temperature += random.uniform(0.1, 0.5)
        else:
            self.motor_temperature -= random.uniform(0.1, 0.3)
        self.motor_temperature = round(max(30.0, min(105.0, self.motor_temperature)), 1)

        # ── Braking ─────────────────────────────────────────────
        if phase["name"] == "braking":
            self.brake_pressure = random.uniform(2.0, 6.0)
            self.brake_temperature += random.uniform(0.5, 1.5)
        else:
            self.brake_pressure = 0.0
            self.brake_temperature -= random.uniform(0.1, 0.3)
        self.brake_pressure = round(self.brake_pressure, 2)
        self.brake_temperature = round(max(25.0, min(180.0, self.brake_temperature)), 1)

        # ── Battery ─────────────────────────────────────────────
        if self.is_charging:
            self.battery_soc += random.uniform(0.3, 0.8)
            self.battery_current = -random.uniform(5, 10)   # negative = charging
        else:
            drain = (self.speed / 100) * 0.08 + random.uniform(0, 0.03)
            self.battery_soc -= drain
            self.battery_current = (self.speed / 100) * 20 + random.uniform(-1, 1)

        self.battery_soc = round(max(5.0, min(100.0, self.battery_soc)), 2)
        self.battery_voltage = 65 + (self.battery_soc / 100) * 15 + random.uniform(-0.5, 0.5)
        self.battery_voltage = round(self.battery_voltage, 2)
        self.battery_current = round(self.battery_current, 2)
        self.battery_temperature += random.uniform(-0.05, 0.15)
        self.battery_temperature = round(max(20.0, min(55.0, self.battery_temperature)), 1)

        # ── Controller ──────────────────────────────────────────
        self.controller_temperature += random.uniform(-0.1, 0.2)
        self.controller_temperature = round(max(28.0, min(85.0, self.controller_temperature)), 1)

        # ── Odometer ────────────────────────────────────────────
        self.odometer += self.speed * (SEND_INTERVAL_SECONDS / 3600)
        self.odometer = round(self.odometer, 3)

        # ── GPS ─────────────────────────────────────────────────
        if self.speed > 0:
            self.gps_index = (self.gps_index + 1) % len(GPS_ROUTE)

        # ── Ambient ─────────────────────────────────────────────
        self.ambient_temperature += random.uniform(-0.05, 0.05)
        self.ambient_temperature = round(self.ambient_temperature, 1)

    def controller_status(self):
        if self.controller_temperature > 80:
            return "warning"
        if self.is_charging:
            return "charging"
        return "ok"

    def communication_status(self):
        return "connected"

    def to_payload(self):
        lat, lon = GPS_ROUTE[self.gps_index]
        return {
            "vehicle_id": VEHICLE_ID,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "battery_voltage": self.battery_voltage,
            "battery_current": self.battery_current,
            "battery_soc": self.battery_soc,
            "battery_temperature": self.battery_temperature,
            "motor_rpm": self.motor_rpm,
            "motor_temperature": self.motor_temperature,
            "motor_torque": self.motor_torque,
            "controller_temperature": self.controller_temperature,
            "controller_status": self.controller_status(),
            "brake_pressure": self.brake_pressure,
            "brake_temperature": self.brake_temperature,
            "speed": self.speed,
            "odometer": self.odometer,
            "ambient_temperature": self.ambient_temperature,
            "gps_latitude": lat + random.uniform(-0.0001, 0.0001),
            "gps_longitude": lon + random.uniform(-0.0001, 0.0001),
            "communication_status": self.communication_status(),
        }


class RealEVDriveCycle:
    """
    Streams real-world electric vehicle Drive & Charge data extracted from
    `Real-world electric vehicle data driving and charging/{Drive,Charge}/Raw.mat`.
    Speed, motor RPM/torque, and brake pressure follow real field pack current & voltage.
    """

    def __init__(self):
        self.frames = load_real_ev_profile()
        if not self.frames:
            raise RuntimeError("No real EV telemetry frames available")

        # Start cleanly on an active moving frame so speed is non-zero immediately
        start_idx = next((i for i, f in enumerate(self.frames) if f.get("speed", 0) >= 15.0), 0)
        self.idx = (start_idx - 1) % len(self.frames)
        self.gps_index = 0
        self.odometer = 1250.0
        self.ambient_temperature = 28.0
        self.speed = 0.0
        self.battery_soc = 85.0
        self.battery_voltage = 72.0
        self.battery_current = 0.0
        self.battery_temperature = 25.0
        self.motor_rpm = 0.0
        self.motor_torque = 0.0
        self.motor_temperature = 35.0
        self.controller_temperature = 32.0
        self.brake_pressure = 0.0
        self.brake_temperature = 26.0
        self.is_charging = False
        self._phase_name = "cruise"
        self._source_folder = "RealEV"

    def current_phase(self):
        return {"name": self._phase_name, "source": self._source_folder}

    def advance(self):
        self.idx = (self.idx + 1) % len(self.frames)
        frame = self.frames[self.idx]

        self._phase_name = frame["phase"]
        self._source_folder = frame["source_folder"]
        self.is_charging = frame["mode"] == "charge"

        self.speed = float(frame["speed"])
        self.battery_voltage = float(frame["battery_voltage"])
        self.battery_current = float(frame["battery_current"])
        self.battery_soc = float(frame["battery_soc"])
        self.battery_temperature = float(frame["battery_temperature"])
        self.motor_rpm = float(frame["motor_rpm"])
        self.motor_torque = float(frame["motor_torque"])
        self.motor_temperature = float(frame["motor_temperature"])
        self.controller_temperature = float(frame["controller_temperature"])
        self.brake_pressure = float(frame["brake_pressure"])
        self.brake_temperature = float(frame["brake_temperature"])

        self.odometer = round(self.odometer + self.speed * (SEND_INTERVAL_SECONDS / 3600), 3)
        if self.speed > 0:
            self.gps_index = (self.gps_index + 1) % len(GPS_ROUTE)

    def controller_status(self):
        if self.controller_temperature > 80:
            return "warning"
        if self.is_charging:
            return "charging"
        return "ok"

    def communication_status(self):
        return "connected"

    def to_payload(self):
        lat, lon = GPS_ROUTE[self.gps_index]
        return {
            "vehicle_id": VEHICLE_ID,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "battery_voltage": self.battery_voltage,
            "battery_current": self.battery_current,
            "battery_soc": self.battery_soc,
            "battery_temperature": self.battery_temperature,
            "motor_rpm": self.motor_rpm,
            "motor_temperature": self.motor_temperature,
            "motor_torque": self.motor_torque,
            "controller_temperature": self.controller_temperature,
            "controller_status": self.controller_status(),
            "brake_pressure": self.brake_pressure,
            "brake_temperature": self.brake_temperature,
            "speed": self.speed,
            "odometer": self.odometer,
            "ambient_temperature": self.ambient_temperature,
            "gps_latitude": lat + random.uniform(-0.0001, 0.0001),
            "gps_longitude": lon + random.uniform(-0.0001, 0.0001),
            "communication_status": self.communication_status(),
        }


# ─────────────────────────────────────────────────────────────
# Main Loop
# ─────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Elespa HEV Telemetry Simulator")
    parser.add_argument(
        "--source",
        choices=["real", "synthetic"],
        default="real",
        help="Use real-world EV MAT/JSON dataset (default) or synthetic drive cycle",
    )
    args = parser.parse_args()

    cycle = None
    if args.source == "real":
        try:
            cycle = RealEVDriveCycle()
            source_desc = f"Real-world EV dataset ({len(cycle.frames)} frames)"
        except Exception as exc:
            print(f"[SIM] Real EV profile unavailable ({exc}); falling back to synthetic cycle.")

    if cycle is None:
        cycle = DriveCycle()
        source_desc = "Synthetic DriveCycle"

    print("=" * 60)
    print("  Elespa Vehicle Data Simulator")
    print(f"  Source: {source_desc}")
    print(f"  Target: {INGEST_ENDPOINT}")
    print(f"  VIN:    {VEHICLE_VIN}")
    print(f"  Interval: {SEND_INTERVAL_SECONDS}s")
    print("=" * 60)

    session = requests.Session()

    while True:
        try:
            cycle.advance()
            payload = cycle.to_payload()

            response = session.post(INGEST_ENDPOINT, json=payload, timeout=5)

            phase_info = cycle.current_phase()
            phase = phase_info["name"]
            src = phase_info.get("source", "sim")
            print(
                f"[{datetime.now().strftime('%H:%M:%S')}] "
                f"[{src}] Phase={phase:<12} "
                f"Speed={cycle.speed:>5.1f}km/h  "
                f"SOC={cycle.battery_soc:>5.1f}%  "
                f"Volt={cycle.battery_voltage:>5.1f}V  "
                f"BattT={cycle.battery_temperature:>4.1f}°C  "
                f"HTTP={response.status_code}"
            )

        except requests.exceptions.ConnectionError:
            print("[SIM] ⚠️  Cannot reach backend — is FastAPI running?")
        except Exception as e:
            print(f"[SIM] Error: {e}")

        time.sleep(SEND_INTERVAL_SECONDS)


if __name__ == "__main__":
    main()
