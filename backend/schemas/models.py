"""Pydantic schemas for JAL-SANKETH 2.0 FastAPI API."""
from typing import Optional, Dict
from pydantic import BaseModel, Field


class PredictRequest(BaseModel):
    mode: str = Field(default="replay", description="'replay' for historical date inference or 'custom' for explicit feature vector")
    issue_date: Optional[str] = Field(default=None, description="Historical YYYY-MM-DD issue date for replay mode")
    station_id: Optional[str] = Field(default=None, description="Optional station ID filter (e.g., OD001)")
    features: Optional[Dict[str, Optional[float]]] = Field(default=None, description="Explicit 18-feature input dictionary")


class SimulateRequest(BaseModel):
    rainfall_mm: Optional[float] = Field(default=65.0, ge=0.0, le=500.0)
    hand_m: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    slope_deg: Optional[float] = Field(default=None, ge=0.0, le=90.0)
    impervious_fraction: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    antecedent_mm: Optional[float] = Field(default=None, ge=0.0, le=1000.0)
    soil_moisture_fraction: Optional[float] = Field(default=None, ge=0.0, le=1.0)


class AcknowledgeAlertRequest(BaseModel):
    alert_id: str = Field(..., min_length=4, max_length=64)
    acknowledged_by: str = Field(default="Observatory Operator", min_length=1, max_length=80)
    note: Optional[str] = Field(default=None, max_length=240)


class IssueAdvisoryRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=140)
    region: str = Field(..., min_length=2, max_length=120)
    severity: str = Field(..., pattern="^(Critical|High|Moderate|Low)$")
    summary: str = Field(..., min_length=4, max_length=600)
    source: str = Field(default="Local Observatory Desk", max_length=100)
