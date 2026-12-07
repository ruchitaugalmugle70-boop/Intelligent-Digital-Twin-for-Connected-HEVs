"""
WebSocket Manager
=================
Provides real-time live telemetry & twin-state push to connected dashboard clients.
When new telemetry or AI state arrives, it is broadcast to all WebSocket clients
watching that vehicle.
"""

import json
from typing import Dict, List

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.database.connection import SessionLocal
from app.services.twin_state import build_twin_state

router = APIRouter(tags=["WebSocket"])


class ConnectionManager:
    """Manages active WebSocket connections per vehicle."""

    def __init__(self):
        self._connections: Dict[int, List[WebSocket]] = {}

    async def connect(self, vehicle_id: int, websocket: WebSocket):
        await websocket.accept()
        if vehicle_id not in self._connections:
            self._connections[vehicle_id] = []
        self._connections[vehicle_id].append(websocket)

    def disconnect(self, vehicle_id: int, websocket: WebSocket):
        if vehicle_id in self._connections:
            try:
                self._connections[vehicle_id].remove(websocket)
            except ValueError:
                pass

    async def broadcast(self, vehicle_id: int, data: dict):
        """Push a message to all clients watching this vehicle."""
        if vehicle_id not in self._connections:
            return
        dead = []
        payload = json.dumps(data, default=str)
        for ws in self._connections[vehicle_id]:
            try:
                await ws.send_text(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(vehicle_id, ws)

    def active_count(self, vehicle_id: int) -> int:
        return len(self._connections.get(vehicle_id, []))


manager = ConnectionManager()


@router.websocket("/ws/vehicle/{vehicle_id}")
async def vehicle_websocket(vehicle_id: int, websocket: WebSocket):
    """
    WebSocket endpoint — dashboard connects here to receive live telemetry and
    synchronized Digital Twin updates. Sends current snapshot on initial connect.
    """
    await manager.connect(vehicle_id, websocket)
    try:
        await websocket.send_text(json.dumps({
            "type": "connected",
            "vehicle_id": vehicle_id,
            "message": "Live telemetry stream connected",
        }))

        # Push current Twin snapshot immediately so UI doesn't wait for next ingest tick
        db = SessionLocal()
        try:
            snapshot = build_twin_state(vehicle_id, db)
        finally:
            db.close()

        if snapshot and snapshot.get("telemetry"):
            await websocket.send_text(json.dumps({
                "type": "snapshot",
                **snapshot["telemetry"],
                "health_score": snapshot["decision_support"]["overall_health_score"],
                "twin_state": snapshot,
            }, default=str))

        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(vehicle_id, websocket)
