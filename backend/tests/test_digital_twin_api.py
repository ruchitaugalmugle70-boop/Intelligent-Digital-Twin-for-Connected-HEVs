"""
Integration tests for Elespa Intelligent Digital Twin Backend (Step 1).
Uses FastAPI TestClient against an isolated temporary SQLite database.
"""

import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Point DATABASE_URL to a temporary test SQLite file before importing app
_BACKEND_DIR = Path(__file__).resolve().parents[1]
_TEST_DB = _BACKEND_DIR / "test_elespa_twin.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB}"

if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.main import app  # noqa: E402
from app.database.base import Base  # noqa: E402
from app.database.connection import engine  # noqa: E402


@pytest.fixture(scope="module")
def client():
    if _TEST_DB.exists():
        _TEST_DB.unlink()
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(bind=engine)
    if _TEST_DB.exists():
        _TEST_DB.unlink()


def test_health_and_default_vehicle(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"

    db_res = client.get("/health/database")
    assert db_res.status_code == 200
    assert db_res.json()["database"] == "connected"

    vehicles = client.get("/vehicles/").json()
    assert len(vehicles) >= 1
    assert vehicles[0]["vin"] == "EL-SCOOTER-001"


def test_telemetry_ingest_triggers_ai_and_websocket_broadcast(client):
    now = datetime.now(timezone.utc)
    payload = {
        "vehicle_id": 1,
        "timestamp": now.isoformat(),
        "battery_voltage": 72.1,
        "battery_current": 18.5,
        "battery_soc": 81.0,
        "battery_temperature": 31.5,
        "motor_rpm": 2200.0,
        "motor_temperature": 62.0,
        "motor_torque": 16.0,
        "controller_temperature": 44.0,
        "controller_status": "normal",
        "brake_pressure": 0.5,
        "brake_temperature": 29.0,
        "speed": 48.0,
        "odometer": 1254.0,
        "ambient_temperature": 30.0,
        "gps_latitude": 18.5204,
        "gps_longitude": 73.8567,
        "communication_status": "connected",
    }

    with client.websocket_connect("/ws/vehicle/1") as ws:
        conn_msg = ws.receive_json()
        assert conn_msg["type"] == "connected"

        ingest_res = client.post("/telemetry/ingest", json=payload)
        assert ingest_res.status_code == 201
        assert ingest_res.json()["speed"] == 48.0

        ws_msg = ws.receive_json()
        assert ws_msg["type"] == "telemetry_update"
        assert ws_msg["speed"] == 48.0
        assert "twin_state" in ws_msg
        assert set(ws_msg["twin_state"]["subsystems"].keys()) == {
            "battery",
            "motor",
            "controller",
            "braking",
        }


def test_unified_twin_state_and_decision_support(client):
    # Push high motor temp reading to trigger thermal advisory & diagnostic DTC
    hot_payload = {
        "vehicle_id": 1,
        "timestamp": (datetime.now(timezone.utc) + timedelta(seconds=5)).isoformat(),
        "battery_voltage": 70.5,
        "battery_current": 45.0,
        "battery_soc": 18.0,
        "battery_temperature": 47.0,
        "motor_rpm": 3800.0,
        "motor_temperature": 88.0,
        "motor_torque": 31.0,
        "controller_temperature": 76.0,
        "controller_status": "derated",
        "brake_pressure": 4.2,
        "brake_temperature": 78.0,
        "speed": 72.0,
        "odometer": 1255.0,
        "ambient_temperature": 38.0,
        "gps_latitude": 18.5220,
        "gps_longitude": 73.8600,
        "communication_status": "connected",
    }
    res = client.post("/telemetry/ingest", json=hot_payload)
    assert res.status_code == 201

    state_res = client.get("/twin/1/state")
    assert state_res.status_code == 200
    state = state_res.json()
    assert state["telemetry"]["motor_temperature"] == 88.0
    assert state["rider_behaviour"] is not None
    assert len(state["maintenance_predictions"]) == 4

    ds = state["decision_support"]
    assert ds["risk_level"] in ("Moderate", "High", "Critical")
    assert len(ds["advisories"]) >= 1

    diag_res = client.get("/twin/1/diagnostics")
    assert diag_res.status_code == 200
    assert diag_res.json()["active_fault_count"] >= 1


def test_external_ai_integration_and_simulations(client):
    health_res = client.post(
        "/ai/health",
        json={
            "vehicle_id": 1,
            "subsystem_type": "battery",
            "health_score": 0.78,
            "remaining_useful_life_hours": 1950.0,
            "degradation_rate": 0.0004,
            "confidence": 0.94,
            "source_system": "CSE-AI-02",
        },
    )
    assert health_res.status_code == 201

    rider_res = client.post(
        "/ai/rider-behaviour",
        json={
            "vehicle_id": 1,
            "classification": "Safe",
            "behaviour_score": 86.0,
            "energy_efficiency": 89.0,
            "harsh_braking_events": 1,
            "rapid_accel_events": 0,
            "source_system": "CSE-AI-04",
        },
    )
    assert rider_res.status_code == 201

    deg_res = client.post(
        "/simulation/degradation",
        json={"vehicle_id": 1, "subsystem": "battery", "horizon_hours": 200},
    )
    assert deg_res.status_code == 200
    assert len(deg_res.json()["data_points"]) > 0

    maint_res = client.post(
        "/simulation/maintenance",
        json={"vehicle_id": 1, "health_threshold": 0.30, "lookahead_days": 365},
    )
    assert maint_res.status_code == 200
    assert len(maint_res.json()["maintenance_events"]) == 4

    fleet_res = client.get("/twin/fleet/summary")
    assert fleet_res.status_code == 200
    assert fleet_res.json()["total_vehicles"] >= 1


def test_diagnostics_scan_maintenance_records_trends_and_api_key(client, monkeypatch):
    # Maintenance record CRUD
    rec_res = client.post(
        "/ai/maintenance-records",
        json={
            "vehicle_id": 1,
            "service_date": "2026-11-15",
            "subsystem_type": "braking",
            "description": "Replaced front brake pads",
            "performed_by": "Elespa Service Center",
            "odometer_at_service": 1200.0,
            "status": "completed",
        },
    )
    assert rec_res.status_code == 201
    list_res = client.get("/ai/maintenance-records/1")
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1

    # On-demand diagnostic scan
    scan_res = client.post("/twin/1/diagnostics/scan")
    assert scan_res.status_code == 200
    assert len(scan_res.json()["results"]) >= 1

    # Trends and hypothetical simulations
    trends_res = client.post(
        "/simulation/trends",
        json={"vehicle_id": 1, "trend_window_hours": 24, "projection_days": 14},
    )
    assert trends_res.status_code == 200
    assert trends_res.json()["trends"] is not None

    hypo_res = client.post(
        "/simulation/hypothetical",
        json={"vehicle_id": 1, "ambient_temperature": 42.0, "daily_km": 60.0, "load_factor": 0.8, "horizon_days": 30},
    )
    assert hypo_res.status_code == 200
    assert hypo_res.json()["hypothetical_summary"] is not None

    # API key security check when DIGITAL_TWIN_API_KEY is enabled
    import app.api.security as security_mod
    monkeypatch.setattr(security_mod, "DIGITAL_TWIN_API_KEY", "secret-twin-key")
    unauth = client.post(
        "/ai/health",
        json={"vehicle_id": 1, "subsystem_type": "motor", "health_score": 0.9},
    )
    assert unauth.status_code == 401

    auth = client.post(
        "/ai/health",
        headers={"X-API-Key": "secret-twin-key"},
        json={"vehicle_id": 1, "subsystem_type": "motor", "health_score": 0.9},
    )
    assert auth.status_code == 201


def test_real_ev_dataset_and_tensorflow_health_monitoring(client):
    from pathlib import Path
    import sys

    sim_dir = Path(__file__).resolve().parents[2] / "simulation"
    if str(sim_dir) not in sys.path:
        sys.path.insert(0, str(sim_dir))

    from simulator import RealEVDriveCycle
    from app.services.ai_engine import ai_engine

    assert ai_engine.backend_name == "tensorflow"
    cycle = RealEVDriveCycle()
    assert len(cycle.frames) > 0

    cycle.advance()
    payload = cycle.to_payload()
    assert payload["speed"] >= 0.0
    assert 5.0 <= payload["battery_soc"] <= 100.0
    assert payload["battery_voltage"] > 0.0

    ingest_res = client.post("/telemetry/ingest", json=payload)
    assert ingest_res.status_code == 201

    state_res = client.get("/twin/1/state")
    assert state_res.status_code == 200
    body = state_res.json()
    assert body["sync_status"]["ai_backend"] == "tensorflow"
    assert set(body["subsystems"].keys()) == {"battery", "motor", "controller", "braking"}
    assert 0.0 <= body["decision_support"]["overall_health_score"] <= 100.0
