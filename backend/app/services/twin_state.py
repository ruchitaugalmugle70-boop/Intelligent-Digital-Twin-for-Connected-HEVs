"""
Unified Digital Twin State Builder
==================================
Aggregates Vehicle metadata, Telemetry, SubsystemHealth, AI outputs,
Diagnostics, and Decision Support into a single serializable snapshot.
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
from app.models.vehicle import Vehicle
from app.services.ai_engine import ai_engine
from app.services.decision_support import build_decision_support


def _serialize_model(obj: Any) -> Dict[str, Any]:
    data: Dict[str, Any] = {}
    for col in obj.__table__.columns:
        val = getattr(obj, col.name)
        if hasattr(val, "value"):
            val = val.value
        elif hasattr(val, "isoformat"):
            val = val.isoformat()
        data[col.name] = val
    return data


def get_latest_subsystems_map(vehicle_id: int, db: Session) -> Dict[str, Dict[str, Any]]:
    """Return latest health dictionary keyed by subsystem ('battery', 'motor', ...)."""
    result: Dict[str, Dict[str, Any]] = {}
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
        if row:
            result[sub_enum.value] = _serialize_model(row)
        else:
            result[sub_enum.value] = {
                "vehicle_id": vehicle_id,
                "subsystem_type": sub_enum.value,
                "health_score": 0.90,
                "remaining_useful_life_hours": 3000.0,
                "degradation_rate": 0.0002,
                "confidence": 0.85,
                "source_system": "baseline",
            }
    return result


def build_twin_state(
    vehicle_id: int,
    db: Session,
    sync_meta: Optional[Dict[str, Any]] = None,
) -> Optional[Dict[str, Any]]:
    """Assemble the complete Digital Twin snapshot for a vehicle."""
    vehicle = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not vehicle:
        return None

    latest_tel = (
        db.query(Telemetry)
        .filter(Telemetry.vehicle_id == vehicle_id)
        .order_by(Telemetry.timestamp.desc())
        .first()
    )
    tel_dict = _serialize_model(latest_tel) if latest_tel else None

    subsystems = get_latest_subsystems_map(vehicle_id, db)

    latest_rider = (
        db.query(RiderBehaviour)
        .filter(RiderBehaviour.vehicle_id == vehicle_id)
        .order_by(RiderBehaviour.timestamp.desc())
        .first()
    )
    rider_dict = _serialize_model(latest_rider) if latest_rider else None

    predictions: List[Dict[str, Any]] = []
    for sub_enum in SubsystemType:
        pred = (
            db.query(MaintenancePrediction)
            .filter(
                MaintenancePrediction.vehicle_id == vehicle_id,
                MaintenancePrediction.subsystem_type == sub_enum.value,
            )
            .order_by(MaintenancePrediction.timestamp.desc())
            .first()
        )
        if pred:
            predictions.append(_serialize_model(pred))

    diag_rows = (
        db.query(DiagnosticReport)
        .filter(DiagnosticReport.vehicle_id == vehicle_id)
        .order_by(DiagnosticReport.timestamp.desc())
        .limit(10)
        .all()
    )
    diagnostics = [_serialize_model(d) for d in diag_rows]

    decision_support = build_decision_support(
        vehicle_id=vehicle_id,
        telemetry=tel_dict,
        subsystems=subsystems,
        rider_behaviour=rider_dict,
        maintenance_predictions=predictions,
    )

    sync_status = sync_meta or {
        "consistent": True,
        "warnings": [],
        "ai_backend": ai_engine.backend_name,
        "last_telemetry_at": tel_dict["timestamp"] if tel_dict else None,
        "snapshot_at": datetime.now(timezone.utc).isoformat(),
    }

    return {
        "vehicle": _serialize_model(vehicle),
        "telemetry": tel_dict,
        "sync_status": sync_status,
        "subsystems": subsystems,
        "rider_behaviour": rider_dict,
        "maintenance_predictions": predictions,
        "diagnostics": diagnostics,
        "decision_support": decision_support.model_dump(mode="json"),
    }
