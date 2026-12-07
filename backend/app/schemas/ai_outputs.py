"""
Pydantic Schemas for AI Integration, Digital Twin State, and Decision Support.
"""

from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class SubsystemHealthIn(BaseModel):
    vehicle_id: int
    timestamp: Optional[datetime] = None
    subsystem_type: Literal["battery", "motor", "controller", "braking"]
    health_score: float = Field(..., ge=0.0, le=1.0)
    remaining_useful_life_hours: Optional[float] = Field(None, ge=0.0)
    degradation_rate: Optional[float] = Field(None, ge=0.0)
    confidence: Optional[float] = Field(None, ge=0.0, le=1.0)
    source_system: str = "CSE-AI-02"


class SubsystemHealthOut(SubsystemHealthIn):
    id: int
    timestamp: datetime
    model_config = ConfigDict(from_attributes=True)


class RiderBehaviourIn(BaseModel):
    vehicle_id: int
    timestamp: Optional[datetime] = None
    classification: Literal["Eco", "Safe", "Aggressive"]
    behaviour_score: float = Field(..., ge=0.0, le=100.0)
    energy_efficiency: float = Field(..., ge=0.0, le=100.0)
    harsh_braking_events: int = Field(0, ge=0)
    rapid_accel_events: int = Field(0, ge=0)
    source_system: str = "CSE-AI-04"


class RiderBehaviourOut(RiderBehaviourIn):
    id: int
    timestamp: datetime
    model_config = ConfigDict(from_attributes=True)


class MaintenancePredictionIn(BaseModel):
    vehicle_id: int
    timestamp: Optional[datetime] = None
    subsystem_type: Literal["battery", "motor", "controller", "braking"]
    failure_probability: float = Field(..., ge=0.0, le=1.0)
    predicted_failure_date: Optional[date] = None
    days_remaining: int = Field(..., ge=0)
    urgency: Literal["ok", "watch", "soon", "urgent"]
    recommended_action: str
    source_system: str = "CSE-AI-03"


class MaintenancePredictionOut(MaintenancePredictionIn):
    id: int
    timestamp: datetime
    model_config = ConfigDict(from_attributes=True)


class DiagnosticReportIn(BaseModel):
    vehicle_id: int
    timestamp: Optional[datetime] = None
    dtc_code: str
    module: Literal["BMS", "MOTOR", "ECU", "BRAKE", "CAN"]
    severity: Literal["pass", "info", "warn", "critical"]
    description: str
    recommendation: Optional[str] = None
    status: Literal["PASS", "INFO", "ACTIVE", "RESOLVED"] = "ACTIVE"
    source_system: str = "CSE-AI-05"


class DiagnosticReportOut(DiagnosticReportIn):
    id: int
    timestamp: datetime
    model_config = ConfigDict(from_attributes=True)


class MaintenanceRecordIn(BaseModel):
    vehicle_id: int
    service_date: date
    subsystem_type: str
    description: str
    performed_by: Optional[str] = None
    odometer_at_service: Optional[float] = Field(None, ge=0.0)
    status: str = "completed"


class MaintenanceRecordOut(MaintenanceRecordIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class DecisionAdvisory(BaseModel):
    id: str
    subsystem: str
    severity: Literal["info", "warning", "critical"]
    title: str
    recommendation: str
    risk_score: float = Field(..., ge=0.0, le=100.0)


class DecisionSupportOut(BaseModel):
    vehicle_id: int
    evaluated_at: datetime
    overall_health_score: float
    failure_risk_index: float
    risk_level: Literal["Low", "Moderate", "High", "Critical"]
    next_maintenance_days: Optional[int] = None
    advisories: List[DecisionAdvisory]


class TwinStateOut(BaseModel):
    vehicle: Dict[str, Any]
    telemetry: Optional[Dict[str, Any]] = None
    sync_status: Dict[str, Any]
    subsystems: Dict[str, Dict[str, Any]]
    rider_behaviour: Optional[Dict[str, Any]] = None
    maintenance_predictions: List[Dict[str, Any]]
    diagnostics: List[Dict[str, Any]]
    decision_support: DecisionSupportOut
