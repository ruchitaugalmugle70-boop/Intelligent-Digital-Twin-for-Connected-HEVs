"""
Digital Twin Synchronization Service
====================================
Processes incoming telemetry updates:
1. Validates timestamp ordering & sensor consistency (SRS §4)
2. Persists telemetry
3. Runs TensorFlow AI Engine when fresh upstream AI scores aren't present
4. Updates SubsystemHealth, RiderBehaviour, MaintenancePrediction, and DiagnosticReport
"""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.ai_outputs import (
    DiagnosticReport,
    MaintenancePrediction,
    RiderBehaviour,
)
from app.models.subsystem_health import SubsystemHealth, SubsystemType
from app.models.telemetry import Telemetry
from app.schemas.telemetry import TelemetryIngest
from app.services.ai_engine import ai_engine


def _to_naive_utc(dt: datetime) -> datetime:
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def verify_telemetry_consistency(payload: TelemetryIngest, latest_record: Optional[Telemetry]) -> Dict[str, Any]:
    """Check timestamp monotonicity and physical plausibility of incoming telemetry."""
    warnings: List[str] = []
    incoming_ts = _to_naive_utc(payload.timestamp)

    if latest_record is not None:
        prev_ts = _to_naive_utc(latest_record.timestamp)
        if incoming_ts < prev_ts:
            warnings.append("out_of_order_timestamp")
        if payload.odometer is not None and latest_record.odometer is not None:
            if payload.odometer + 0.1 < latest_record.odometer:
                warnings.append("odometer_regression")

    if payload.battery_temperature is not None and not (-30.0 <= payload.battery_temperature <= 95.0):
        warnings.append("battery_temperature_out_of_range")
    if payload.motor_temperature is not None and not (-30.0 <= payload.motor_temperature <= 160.0):
        warnings.append("motor_temperature_out_of_range")

    return {
        "consistent": len(warnings) == 0,
        "warnings": warnings,
        "synced_at": datetime.now(timezone.utc).isoformat(),
    }


def _latest_health_map(vehicle_id: int, db: Session) -> Dict[str, float]:
    health_map: Dict[str, float] = {}
    for sub_enum in SubsystemType:
        row = (
            db.query(SubsystemHealth)
            .filter(
                SubsystemHealth.vehicle_id == vehicle_id,
                SubsystemHealth.subsystem_type == sub_enum,
            )
            .order_by(SubsystemHealth.timestamp.desc())
            .first()
        )
        if row and row.health_score is not None:
            health_map[sub_enum.value] = row.health_score
    return health_map


def process_telemetry_ingest(payload: TelemetryIngest, db: Session) -> Dict[str, Any]:
    """Persist telemetry, verify consistency, and synchronize AI Twin state."""
    latest = (
        db.query(Telemetry)
        .filter(Telemetry.vehicle_id == payload.vehicle_id)
        .order_by(Telemetry.timestamp.desc())
        .first()
    )

    sync_check = verify_telemetry_consistency(payload, latest)
    ts_naive = _to_naive_utc(payload.timestamp)

    record = Telemetry(
        vehicle_id=payload.vehicle_id,
        timestamp=ts_naive,
        battery_voltage=payload.battery_voltage,
        battery_current=payload.battery_current,
        battery_soc=payload.battery_soc,
        battery_temperature=payload.battery_temperature,
        motor_rpm=payload.motor_rpm,
        motor_temperature=payload.motor_temperature,
        motor_torque=payload.motor_torque,
        controller_temperature=payload.controller_temperature,
        controller_status=payload.controller_status,
        brake_pressure=payload.brake_pressure,
        brake_temperature=payload.brake_temperature,
        speed=payload.speed,
        odometer=payload.odometer,
        ambient_temperature=payload.ambient_temperature,
        gps_latitude=payload.gps_latitude,
        gps_longitude=payload.gps_longitude,
        communication_status=payload.communication_status,
    )
    db.add(record)
    db.flush()

    telemetry_dict = {col.name: getattr(record, col.name) for col in record.__table__.columns}

    # Fetch recent telemetry window for rider behaviour evaluation
    recent_rows = (
        db.query(Telemetry)
        .filter(Telemetry.vehicle_id == payload.vehicle_id)
        .order_by(Telemetry.timestamp.desc())
        .limit(10)
        .all()
    )
    recent_dicts = [
        {col.name: getattr(r, col.name) for col in r.__table__.columns}
        for r in reversed(recent_rows)
    ]

    # Run TensorFlow Twin AI Engine
    prev_health = _latest_health_map(payload.vehicle_id, db)
    subsystems = ai_engine.evaluate_subsystems(telemetry_dict, prev_health)
    rider = ai_engine.evaluate_rider_behaviour(telemetry_dict, recent_dicts)
    forecasts = ai_engine.forecast_maintenance(subsystems)
    diags = ai_engine.detect_diagnostics(telemetry_dict, subsystems)

    for sub in subsystems:
        db.add(
            SubsystemHealth(
                vehicle_id=payload.vehicle_id,
                timestamp=ts_naive,
                subsystem_type=SubsystemType(sub["subsystem_type"]),
                health_score=sub["health_score"],
                remaining_useful_life_hours=sub["remaining_useful_life_hours"],
                degradation_rate=sub["degradation_rate"],
                confidence=sub["confidence"],
                source_system=sub["source_system"],
            )
        )

    db.add(
        RiderBehaviour(
            vehicle_id=payload.vehicle_id,
            timestamp=ts_naive,
            classification=rider["classification"],
            behaviour_score=rider["behaviour_score"],
            energy_efficiency=rider["energy_efficiency"],
            harsh_braking_events=rider["harsh_braking_events"],
            rapid_accel_events=rider["rapid_accel_events"],
            source_system=rider["source_system"],
        )
    )

    for fc in forecasts:
        db.add(
            MaintenancePrediction(
                vehicle_id=payload.vehicle_id,
                timestamp=ts_naive,
                subsystem_type=fc["subsystem_type"],
                failure_probability=fc["failure_probability"],
                predicted_failure_date=fc["predicted_failure_date"],
                days_remaining=fc["days_remaining"],
                urgency=fc["urgency"],
                recommended_action=fc["recommended_action"],
                source_system=fc["source_system"],
            )
        )

    # Avoid spamming duplicate active DTCs if the same code is already latest ACTIVE
    for d in diags:
        existing_latest = (
            db.query(DiagnosticReport)
            .filter(
                DiagnosticReport.vehicle_id == payload.vehicle_id,
                DiagnosticReport.dtc_code == d["dtc_code"],
            )
            .order_by(DiagnosticReport.timestamp.desc())
            .first()
        )
        if not existing_latest or existing_latest.status != d["status"]:
            db.add(
                DiagnosticReport(
                    vehicle_id=payload.vehicle_id,
                    timestamp=ts_naive,
                    dtc_code=d["dtc_code"],
                    module=d["module"],
                    severity=d["severity"],
                    description=d["description"],
                    recommendation=d["recommendation"],
                    status=d["status"],
                    source_system=f"TwinAI-{ai_engine.backend_name}",
                )
            )

    db.commit()
    db.refresh(record)

    return {
        "record": record,
        "sync_check": sync_check,
    }
