"""
Telemetry API Router
====================
Handles ingestion of incoming vehicle telemetry data, synchronizes the Digital Twin
state, broadcasts live updates over WebSocket, and serves historical telemetry.
"""

from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.security import verify_api_key
from app.api.websocket import manager
from app.database.connection import get_db
from app.models.telemetry import Telemetry
from app.models.vehicle import Vehicle
from app.schemas.telemetry import TelemetryIngest, TelemetryResponse
from app.services.sync_service import process_telemetry_ingest
from app.services.twin_state import build_twin_state

router = APIRouter(prefix="/telemetry", tags=["Telemetry"])


@router.post(
    "/ingest",
    response_model=TelemetryResponse,
    status_code=201,
    dependencies=[Depends(verify_api_key)],
)
async def ingest_telemetry(payload: TelemetryIngest, db: Session = Depends(get_db)):
    """
    Receive telemetry data from the vehicle TCU or simulator.
    Validates consistency, updates AI Twin state, stores the reading, and
    broadcasts the synchronized update to WebSocket subscribers.
    """
    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not vehicle:
        raise HTTPException(
            status_code=404,
            detail=f"Vehicle {payload.vehicle_id} is not registered",
        )

    result = process_telemetry_ingest(payload, db)
    record = result["record"]

    # Build unified snapshot and broadcast flat + structured state for backward compatibility
    twin_state = build_twin_state(payload.vehicle_id, db, sync_meta=result["sync_check"])
    if twin_state and twin_state.get("telemetry"):
        ws_payload = {
            "type": "telemetry_update",
            **twin_state["telemetry"],
            "health_score": twin_state["decision_support"]["overall_health_score"],
            "twin_state": twin_state,
        }
        await manager.broadcast(payload.vehicle_id, ws_payload)

    return record


@router.get("/latest/{vehicle_id}", response_model=TelemetryResponse)
def get_latest_telemetry(vehicle_id: int, db: Session = Depends(get_db)):
    """Return the most recent telemetry record for a given vehicle."""
    record = (
        db.query(Telemetry)
        .filter(Telemetry.vehicle_id == vehicle_id)
        .order_by(Telemetry.timestamp.desc())
        .first()
    )
    if not record:
        raise HTTPException(
            status_code=404,
            detail=f"No telemetry found for vehicle {vehicle_id}",
        )
    return record


@router.get("/history/{vehicle_id}", response_model=List[TelemetryResponse])
def get_telemetry_history(
    vehicle_id: int,
    limit: int = Query(default=100, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    """Return the last N telemetry records for a given vehicle."""
    return (
        db.query(Telemetry)
        .filter(Telemetry.vehicle_id == vehicle_id)
        .order_by(Telemetry.timestamp.desc())
        .limit(limit)
        .all()
    )
