"""
AI Integration API Router
=========================
Exposes ingestion and query endpoints for upstream AI systems (SRS §4, §8):
- CSE-AI-02: Vehicle Health Assessment
- CSE-AI-03: Predictive Maintenance
- CSE-AI-04: Rider Behaviour Analysis
- CSE-AI-05: AI Technician Assistant Diagnostics
"""

from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.security import verify_api_key
from app.api.websocket import manager
from app.database.connection import get_db
from app.models.ai_outputs import (
    DiagnosticReport,
    MaintenancePrediction,
    MaintenanceRecord,
    RiderBehaviour,
)
from app.models.subsystem_health import SubsystemHealth, SubsystemType
from app.models.vehicle import Vehicle
from app.schemas.ai_outputs import (
    DiagnosticReportIn,
    DiagnosticReportOut,
    MaintenancePredictionIn,
    MaintenancePredictionOut,
    MaintenanceRecordIn,
    MaintenanceRecordOut,
    RiderBehaviourIn,
    RiderBehaviourOut,
    SubsystemHealthIn,
    SubsystemHealthOut,
)
from app.services.twin_state import build_twin_state

router = APIRouter(prefix="/ai", tags=["AI Integration"])


def _ensure_vehicle(vehicle_id: int, db: Session) -> None:
    if not db.query(Vehicle).filter(Vehicle.id == vehicle_id).first():
        raise HTTPException(status_code=404, detail=f"Vehicle {vehicle_id} not found")


def _naive_utc(dt: Optional[datetime]) -> datetime:
    val = dt or datetime.now(timezone.utc)
    return val.astimezone(timezone.utc).replace(tzinfo=None) if val.tzinfo else val


async def _broadcast_twin_update(vehicle_id: int, db: Session) -> None:
    snapshot = build_twin_state(vehicle_id, db)
    if snapshot:
        await manager.broadcast(vehicle_id, {
            "type": "ai_update",
            "vehicle_id": vehicle_id,
            "health_score": snapshot["decision_support"]["overall_health_score"],
            "twin_state": snapshot,
        })


@router.post("/health", response_model=SubsystemHealthOut, status_code=201, dependencies=[Depends(verify_api_key)])
async def ingest_subsystem_health(payload: SubsystemHealthIn, db: Session = Depends(get_db)):
    """Ingest subsystem health score & RUL from CSE-AI-02."""
    _ensure_vehicle(payload.vehicle_id, db)
    record = SubsystemHealth(
        vehicle_id=payload.vehicle_id,
        timestamp=_naive_utc(payload.timestamp),
        subsystem_type=SubsystemType(payload.subsystem_type),
        health_score=payload.health_score,
        remaining_useful_life_hours=payload.remaining_useful_life_hours,
        degradation_rate=payload.degradation_rate,
        confidence=payload.confidence,
        source_system=payload.source_system,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    await _broadcast_twin_update(payload.vehicle_id, db)
    return SubsystemHealthOut(
        id=record.id,
        vehicle_id=record.vehicle_id,
        timestamp=record.timestamp,
        subsystem_type=record.subsystem_type.value,
        health_score=record.health_score,
        remaining_useful_life_hours=record.remaining_useful_life_hours,
        degradation_rate=record.degradation_rate,
        confidence=record.confidence,
        source_system=record.source_system or "CSE-AI-02",
    )


@router.get("/health/{vehicle_id}", response_model=List[SubsystemHealthOut])
def get_subsystem_health(
    vehicle_id: int,
    limit: int = Query(default=20, ge=1, le=200),
    db: Session = Depends(get_db),
):
    """Fetch recent subsystem health entries for a vehicle."""
    _ensure_vehicle(vehicle_id, db)
    rows = (
        db.query(SubsystemHealth)
        .filter(SubsystemHealth.vehicle_id == vehicle_id)
        .order_by(SubsystemHealth.timestamp.desc())
        .limit(limit)
        .all()
    )
    return [
        SubsystemHealthOut(
            id=r.id,
            vehicle_id=r.vehicle_id,
            timestamp=r.timestamp,
            subsystem_type=r.subsystem_type.value,
            health_score=r.health_score or 0.0,
            remaining_useful_life_hours=r.remaining_useful_life_hours,
            degradation_rate=r.degradation_rate,
            confidence=r.confidence,
            source_system=r.source_system or "CSE-AI-02",
        )
        for r in rows
    ]


@router.post("/rider-behaviour", response_model=RiderBehaviourOut, status_code=201, dependencies=[Depends(verify_api_key)])
async def ingest_rider_behaviour(payload: RiderBehaviourIn, db: Session = Depends(get_db)):
    """Ingest rider behaviour classification from CSE-AI-04."""
    _ensure_vehicle(payload.vehicle_id, db)
    record = RiderBehaviour(
        vehicle_id=payload.vehicle_id,
        timestamp=_naive_utc(payload.timestamp),
        classification=payload.classification,
        behaviour_score=payload.behaviour_score,
        energy_efficiency=payload.energy_efficiency,
        harsh_braking_events=payload.harsh_braking_events,
        rapid_accel_events=payload.rapid_accel_events,
        source_system=payload.source_system,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    await _broadcast_twin_update(payload.vehicle_id, db)
    return record


@router.get("/rider-behaviour/{vehicle_id}", response_model=List[RiderBehaviourOut])
def get_rider_behaviour(
    vehicle_id: int,
    limit: int = Query(default=20, ge=1, le=200),
    db: Session = Depends(get_db),
):
    _ensure_vehicle(vehicle_id, db)
    return (
        db.query(RiderBehaviour)
        .filter(RiderBehaviour.vehicle_id == vehicle_id)
        .order_by(RiderBehaviour.timestamp.desc())
        .limit(limit)
        .all()
    )


@router.post("/maintenance", response_model=MaintenancePredictionOut, status_code=201, dependencies=[Depends(verify_api_key)])
async def ingest_maintenance_prediction(payload: MaintenancePredictionIn, db: Session = Depends(get_db)):
    """Ingest failure prediction from CSE-AI-03."""
    _ensure_vehicle(payload.vehicle_id, db)
    record = MaintenancePrediction(
        vehicle_id=payload.vehicle_id,
        timestamp=_naive_utc(payload.timestamp),
        subsystem_type=payload.subsystem_type,
        failure_probability=payload.failure_probability,
        predicted_failure_date=payload.predicted_failure_date,
        days_remaining=payload.days_remaining,
        urgency=payload.urgency,
        recommended_action=payload.recommended_action,
        source_system=payload.source_system,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    await _broadcast_twin_update(payload.vehicle_id, db)
    return record


@router.get("/maintenance/{vehicle_id}", response_model=List[MaintenancePredictionOut])
def get_maintenance_predictions(
    vehicle_id: int,
    limit: int = Query(default=20, ge=1, le=200),
    db: Session = Depends(get_db),
):
    _ensure_vehicle(vehicle_id, db)
    return (
        db.query(MaintenancePrediction)
        .filter(MaintenancePrediction.vehicle_id == vehicle_id)
        .order_by(MaintenancePrediction.timestamp.desc())
        .limit(limit)
        .all()
    )


@router.post("/diagnostics", response_model=DiagnosticReportOut, status_code=201, dependencies=[Depends(verify_api_key)])
async def ingest_diagnostic_report(payload: DiagnosticReportIn, db: Session = Depends(get_db)):
    """Ingest diagnostic report / DTC from CSE-AI-05."""
    _ensure_vehicle(payload.vehicle_id, db)
    record = DiagnosticReport(
        vehicle_id=payload.vehicle_id,
        timestamp=_naive_utc(payload.timestamp),
        dtc_code=payload.dtc_code,
        module=payload.module,
        severity=payload.severity,
        description=payload.description,
        recommendation=payload.recommendation,
        status=payload.status,
        source_system=payload.source_system,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    await _broadcast_twin_update(payload.vehicle_id, db)
    return record


@router.get("/diagnostics/{vehicle_id}", response_model=List[DiagnosticReportOut])
def get_diagnostic_reports(
    vehicle_id: int,
    limit: int = Query(default=20, ge=1, le=200),
    db: Session = Depends(get_db),
):
    _ensure_vehicle(vehicle_id, db)
    return (
        db.query(DiagnosticReport)
        .filter(DiagnosticReport.vehicle_id == vehicle_id)
        .order_by(DiagnosticReport.timestamp.desc())
        .limit(limit)
        .all()
    )


@router.post("/maintenance-records", response_model=MaintenanceRecordOut, status_code=201, dependencies=[Depends(verify_api_key)])
def add_maintenance_record(payload: MaintenanceRecordIn, db: Session = Depends(get_db)):
    """Record a completed or scheduled maintenance event (SRS §9)."""
    _ensure_vehicle(payload.vehicle_id, db)
    record = MaintenanceRecord(**payload.model_dump())
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@router.get("/maintenance-records/{vehicle_id}", response_model=List[MaintenanceRecordOut])
def list_maintenance_records(vehicle_id: int, db: Session = Depends(get_db)):
    _ensure_vehicle(vehicle_id, db)
    return (
        db.query(MaintenanceRecord)
        .filter(MaintenanceRecord.vehicle_id == vehicle_id)
        .order_by(MaintenanceRecord.service_date.desc())
        .all()
    )
