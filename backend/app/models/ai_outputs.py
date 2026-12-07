from datetime import date, datetime
from typing import Optional

from sqlalchemy import Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class RiderBehaviour(Base):
    """Stores rider behaviour classification and efficiency metrics (CSE-AI-04)."""

    __tablename__ = "rider_behaviour"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), nullable=False, index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)

    classification: Mapped[str] = mapped_column(String(30), nullable=False)  # Eco | Safe | Aggressive
    behaviour_score: Mapped[float] = mapped_column(Float, nullable=False)  # 0 - 100
    energy_efficiency: Mapped[float] = mapped_column(Float, nullable=False)  # 0 - 100 %
    harsh_braking_events: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    rapid_accel_events: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    source_system: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)


class MaintenancePrediction(Base):
    """Stores failure probability & maintenance forecasts per subsystem (CSE-AI-03)."""

    __tablename__ = "maintenance_predictions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), nullable=False, index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)

    subsystem_type: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    failure_probability: Mapped[float] = mapped_column(Float, nullable=False)  # 0.0 - 1.0
    predicted_failure_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    days_remaining: Mapped[int] = mapped_column(Integer, nullable=False)
    urgency: Mapped[str] = mapped_column(String(20), nullable=False)  # ok | watch | soon | urgent
    recommended_action: Mapped[str] = mapped_column(Text, nullable=False)
    source_system: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)


class DiagnosticReport(Base):
    """Stores DTC codes, anomaly detections, and AI Technician diagnostics (CSE-AI-05)."""

    __tablename__ = "diagnostic_reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), nullable=False, index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)

    dtc_code: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    module: Mapped[str] = mapped_column(String(30), nullable=False)  # BMS | MOTOR | ECU | BRAKE | CAN
    severity: Mapped[str] = mapped_column(String(20), nullable=False)  # pass | info | warn | critical
    description: Mapped[str] = mapped_column(Text, nullable=False)
    recommendation: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE", nullable=False)  # PASS | INFO | ACTIVE | RESOLVED
    source_system: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)


class MaintenanceRecord(Base):
    """Stores historical maintenance logs (SRS §9)."""

    __tablename__ = "maintenance_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), nullable=False, index=True)
    service_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)

    subsystem_type: Mapped[str] = mapped_column(String(50), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    performed_by: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    odometer_at_service: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="completed", nullable=False)
