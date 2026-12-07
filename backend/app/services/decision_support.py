"""
Decision Support Service
========================
Combines telemetry, subsystem health, predictive maintenance, and rider
behaviour to produce actionable risk scores and recommendations (SRS §4, §5).
"""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.schemas.ai_outputs import DecisionAdvisory, DecisionSupportOut


def build_decision_support(
    vehicle_id: int,
    telemetry: Optional[Dict[str, Any]],
    subsystems: Dict[str, Dict[str, Any]],
    rider_behaviour: Optional[Dict[str, Any]],
    maintenance_predictions: List[Dict[str, Any]],
) -> DecisionSupportOut:
    """Evaluate integrated Digital Twin state and emit prioritized advisories."""
    scores = [float(s.get("health_score", 0.85)) for s in subsystems.values()]
    avg_health = (sum(scores) / len(scores)) if scores else 0.85
    overall_health_pct = round(avg_health * 100.0, 1)

    advisories: List[DecisionAdvisory] = []

    for sub_name, sub in subsystems.items():
        score_pct = float(sub.get("health_score", 0.85)) * 100.0
        rul = sub.get("remaining_useful_life_hours")
        if score_pct < 55.0:
            advisories.append(
                DecisionAdvisory(
                    id=f"adv-{sub_name}-crit",
                    subsystem=sub_name,
                    severity="critical",
                    title=f"Critical {sub_name.title()} Degradation ({score_pct:.0f}%)",
                    recommendation=f"Schedule immediate service for {sub_name}; RUL ~{rul:.0f}h." if rul else f"Schedule immediate service for {sub_name}.",
                    risk_score=round(100.0 - score_pct, 1),
                )
            )
        elif score_pct < 75.0:
            advisories.append(
                DecisionAdvisory(
                    id=f"adv-{sub_name}-warn",
                    subsystem=sub_name,
                    severity="warning",
                    title=f"{sub_name.title()} Preventive Inspection Advised ({score_pct:.0f}%)",
                    recommendation=f"Plan preventive maintenance check on {sub_name} within upcoming cycle.",
                    risk_score=round(100.0 - score_pct, 1),
                )
            )

    if telemetry:
        motor_temp = float(telemetry.get("motor_temperature") or 0.0)
        batt_temp = float(telemetry.get("battery_temperature") or 0.0)
        soc = float(telemetry.get("battery_soc") or 100.0)

        if motor_temp > 82.0:
            advisories.append(
                DecisionAdvisory(
                    id="adv-motor-thermal",
                    subsystem="motor",
                    severity="critical" if motor_temp > 92.0 else "warning",
                    title=f"Motor Thermal Stress ({motor_temp:.1f}°C)",
                    recommendation="Reduce continuous peak load or inspect stator cooling airflow.",
                    risk_score=min(95.0, round(motor_temp, 1)),
                )
            )
        if batt_temp > 45.0:
            advisories.append(
                DecisionAdvisory(
                    id="adv-battery-thermal",
                    subsystem="battery",
                    severity="critical" if batt_temp > 52.0 else "warning",
                    title=f"Battery Temperature High ({batt_temp:.1f}°C)",
                    recommendation="Pause fast charging and allow pack thermal equalization.",
                    risk_score=min(95.0, round(batt_temp * 1.5, 1)),
                )
            )
        if soc < 20.0:
            advisories.append(
                DecisionAdvisory(
                    id="adv-battery-soc",
                    subsystem="battery",
                    severity="warning",
                    title=f"Low State of Charge ({soc:.1f}%)",
                    recommendation="Route vehicle to nearest charging dock to avoid deep discharge.",
                    risk_score=70.0,
                )
            )

    if rider_behaviour and rider_behaviour.get("classification") == "Aggressive":
        advisories.append(
            DecisionAdvisory(
                id="adv-rider-behaviour",
                subsystem="braking",
                severity="warning",
                title="Aggressive Riding Pattern Detected",
                recommendation="High acceleration/braking spikes increase brake and battery wear. Recommend Eco throttle profile.",
                risk_score=65.0,
            )
        )

    if not advisories:
        advisories.append(
            DecisionAdvisory(
                id="adv-nominal",
                subsystem="vehicle",
                severity="info",
                title="All Systems Operating Nominally",
                recommendation="No immediate intervention required; continue standard fleet schedule.",
                risk_score=round(max(2.0, 100.0 - overall_health_pct), 1),
            )
        )

    max_prob = max([float(p.get("failure_probability", 0.0)) for p in maintenance_predictions] + [0.0])
    failure_risk_index = round(min(99.0, max(100.0 - overall_health_pct, max_prob * 100.0)), 1)

    if failure_risk_index >= 60.0:
        risk_level = "Critical"
    elif failure_risk_index >= 35.0:
        risk_level = "High"
    elif failure_risk_index >= 18.0:
        risk_level = "Moderate"
    else:
        risk_level = "Low"

    days_list = [int(p["days_remaining"]) for p in maintenance_predictions if "days_remaining" in p]
    next_maintenance_days = min(days_list) if days_list else None

    advisories.sort(key=lambda a: a.risk_score, reverse=True)

    return DecisionSupportOut(
        vehicle_id=vehicle_id,
        evaluated_at=datetime.now(timezone.utc),
        overall_health_score=overall_health_pct,
        failure_risk_index=failure_risk_index,
        risk_level=risk_level,
        next_maintenance_days=next_maintenance_days,
        advisories=advisories,
    )
