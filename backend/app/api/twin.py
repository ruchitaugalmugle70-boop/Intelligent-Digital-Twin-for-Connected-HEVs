"""
Digital Twin & Decision Support API Router
==========================================
Serves the unified Digital Twin snapshot, decision-support advisories,
on-demand diagnostic scans, and multi-vehicle fleet health summaries.
"""

from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.ai_outputs import DiagnosticReport
from app.models.telemetry import Telemetry
from app.models.vehicle import Vehicle
from app.schemas.ai_outputs import DecisionSupportOut, TwinStateOut
from app.services.ai_engine import ai_engine
from app.services.twin_state import build_twin_state, get_latest_subsystems_map

router = APIRouter(prefix="/twin", tags=["Digital Twin"])


@router.get("/fleet/summary")
def get_fleet_summary(db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Return a fleet-wide Digital Twin health & risk summary across all vehicles."""
    vehicles = db.query(Vehicle).all()
    summaries: List[Dict[str, Any]] = []

    for v in vehicles:
        state = build_twin_state(v.id, db)
        if not state:
            continue
        ds = state["decision_support"]
        tel = state["telemetry"] or {}
        summaries.append({
            "vehicle_id": v.id,
            "vin": v.vin,
            "model": f"{v.make} {v.model}",
            "status": v.status,
            "overall_health_score": ds["overall_health_score"],
            "risk_level": ds["risk_level"],
            "failure_risk_index": ds["failure_risk_index"],
            "speed": tel.get("speed"),
            "battery_soc": tel.get("battery_soc"),
            "last_telemetry_at": tel.get("timestamp"),
        })

    avg_health = (
        round(sum(s["overall_health_score"] for s in summaries) / len(summaries), 1)
        if summaries else 0.0
    )

    return {
        "total_vehicles": len(summaries),
        "average_fleet_health": avg_health,
        "vehicles": summaries,
    }


@router.get("/{vehicle_id}/state", response_model=TwinStateOut)
def get_twin_state(vehicle_id: int, db: Session = Depends(get_db)):
    """Return the complete unified Digital Twin state for a vehicle."""
    state = build_twin_state(vehicle_id, db)
    if not state:
        raise HTTPException(status_code=404, detail=f"Vehicle {vehicle_id} not found")
    return state


@router.get("/{vehicle_id}/decision-support", response_model=DecisionSupportOut)
def get_decision_support(vehicle_id: int, db: Session = Depends(get_db)):
    """Return prioritized maintenance & operational advisories for a vehicle."""
    state = build_twin_state(vehicle_id, db)
    if not state:
        raise HTTPException(status_code=404, detail=f"Vehicle {vehicle_id} not found")
    return state["decision_support"]


@router.get("/{vehicle_id}/diagnostics")
def get_vehicle_diagnostics(vehicle_id: int, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Return latest diagnostic reports and CAN/DTC health summary."""
    state = build_twin_state(vehicle_id, db)
    if not state:
        raise HTTPException(status_code=404, detail=f"Vehicle {vehicle_id} not found")
    diagnostics = state["diagnostics"]
    active_faults = [d for d in diagnostics if d.get("status") == "ACTIVE"]
    return {
        "vehicle_id": vehicle_id,
        "mil_status": "ON" if any(d.get("severity") == "critical" for d in active_faults) else "OFF",
        "active_fault_count": len(active_faults),
        "diagnostics": diagnostics,
    }


@router.post("/{vehicle_id}/diagnostics/scan")
def run_diagnostic_scan(vehicle_id: int, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Run an immediate AI diagnostic scan against current vehicle telemetry."""
    vehicle = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail=f"Vehicle {vehicle_id} not found")

    latest_tel = (
        db.query(Telemetry)
        .filter(Telemetry.vehicle_id == vehicle_id)
        .order_by(Telemetry.timestamp.desc())
        .first()
    )
    tel_dict = (
        {col.name: getattr(latest_tel, col.name) for col in latest_tel.__table__.columns}
        if latest_tel else {}
    )
    subsystems_map = get_latest_subsystems_map(vehicle_id, db)
    subsystems_list = list(subsystems_map.values())
    scanned = ai_engine.detect_diagnostics(tel_dict, subsystems_list)

    now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
    for d in scanned:
        db.add(
            DiagnosticReport(
                vehicle_id=vehicle_id,
                timestamp=now_naive,
                dtc_code=d["dtc_code"],
                module=d["module"],
                severity=d["severity"],
                description=d["description"],
                recommendation=d["recommendation"],
                status=d["status"],
                source_system=f"TwinAI-{ai_engine.backend_name}-Scan",
            )
        )
    db.commit()

    return {
        "vehicle_id": vehicle_id,
        "scanned_at": now_naive.isoformat(),
        "results": scanned,
    }
