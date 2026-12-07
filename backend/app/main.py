from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api import ai_integration, simulation, telemetry, twin, vehicles, websocket
from app.config import IS_SQLITE
from app.database.base import Base
from app.database.connection import SessionLocal, engine
import app.models  # noqa: F401 - ensures all ORM tables register on Base.metadata
from app.models.vehicle import Vehicle
from app.services.ai_engine import ai_engine


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize schema in local SQLite dev mode and ensure a default vehicle exists."""
    if IS_SQLITE:
        Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        if db.query(Vehicle).count() == 0:
            db.add(
                Vehicle(
                    vin="EL-SCOOTER-001",
                    make="Elespa",
                    model="E-TWIN Connected Scooter",
                    year=2026,
                    vehicle_type="2W-HEV",
                    status="active",
                )
            )
            db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()
    yield


app = FastAPI(
    title="Elespa Intelligent Digital Twin",
    description="Digital Twin platform for connected hybrid electric vehicles",
    version="1.1.0",
    lifespan=lifespan,
)

# CORS — allow the frontend during development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routers
app.include_router(telemetry.router)
app.include_router(vehicles.router)
app.include_router(simulation.router)
app.include_router(ai_integration.router)
app.include_router(twin.router)
app.include_router(websocket.router)


@app.get("/", tags=["Health"])
def root():
    return {
        "project": "Elespa Intelligent Digital Twin",
        "status": "running",
        "version": "1.1.0",
        "ai_backend": ai_engine.backend_name,
        "database_mode": "sqlite" if IS_SQLITE else "postgresql",
    }


@app.get("/health", tags=["Health"])
def health_check():
    return {"status": "healthy", "ai_backend": ai_engine.backend_name}


@app.get("/health/database", tags=["Health"])
def database_health():
    try:
        with engine.connect() as connection:
            result = connection.execute(text("SELECT 1"))
            value = result.scalar()
        return {"database": "connected", "result": value, "mode": "sqlite" if IS_SQLITE else "postgresql"}
    except Exception as e:
        return {"database": "error", "message": str(e)}
