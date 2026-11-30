"""Single authoritative Odisha-specific configuration for JAL-SANKETH 2.0 (SIH26071)."""
from pathlib import Path
from typing import Dict, Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]

REGION_NAME = "Odisha"
REGION_COUNTRY = "India"
PROBLEM_STATEMENT_ID = "SIH26071"

ODISHA_CENTER = [20.45, 84.40]
ODISHA_DEFAULT_ZOOM = 7
ODISHA_BBOX: Dict[str, float] = {
    "min_lat": 17.70,
    "max_lat": 22.65,
    "min_lon": 81.25,
    "max_lon": 87.55,
}

HEAVY_RAIN_THRESHOLD_MM = 64.5
VERY_HEAVY_RAIN_THRESHOLD_MM = 115.6
EXTREMELY_HEAVY_RAIN_THRESHOLD_MM = 204.5

RISK_TIERS: Dict[str, Dict[str, Any]] = {
    "Low": {
        "min_score": 0.0,
        "max_score": 24.99,
        "color_hex": "#10B981",
        "badge": "LOW",
        "description": "Below advisory rainfall threshold; normal seasonal monitoring.",
    },
    "Moderate": {
        "min_score": 25.0,
        "max_score": 49.99,
        "color_hex": "#F59E0B",
        "badge": "MODERATE",
        "description": "Elevated rainfall hazard; localized waterlogging possible in low-lying areas.",
    },
    "High": {
        "min_score": 50.0,
        "max_score": 74.99,
        "color_hex": "#F97316",
        "badge": "HIGH",
        "description": "Heavy rainfall tier; monitor official IMD and OSDMA advisories closely.",
    },
    "Critical": {
        "min_score": 75.0,
        "max_score": 100.0,
        "color_hex": "#EF4444",
        "badge": "CRITICAL",
        "description": "Severe rainfall hazard; refer immediately to official OSDMA/IMD emergency protocols.",
    },
    "Unavailable": {
        "min_score": None,
        "max_score": None,
        "color_hex": "#64748B",
        "badge": "UNAVAILABLE",
        "description": "Required station or forecast observations unavailable.",
    },
}

DATA_PATHS = {
    "stations_csv": PROJECT_ROOT / "data" / "processed" / "odisha_stations.csv",
    "pilot_locations_json": PROJECT_ROOT / "data" / "metadata" / "pilot_locations.json",
    "supervised_csv": PROJECT_ROOT / "data" / "processed" / "odisha_supervised.csv",
    "imd_daily_csv": PROJECT_ROOT / "data" / "processed" / "odisha_imd_daily.csv",
    "provenance_json": PROJECT_ROOT / "data" / "processed" / "odisha_provenance.json",
    "river_discharge_json": PROJECT_ROOT / "data" / "processed" / "odisha_river_discharge.json",
    "groundwater_json": PROJECT_ROOT / "data" / "processed" / "odisha_groundwater.json",
    "hydrology_provenance_json": PROJECT_ROOT / "data" / "processed" / "odisha_hydrology_provenance.json",
    "model_joblib": PROJECT_ROOT / "models" / "odisha_rainfall.joblib",
    "model_metrics_json": PROJECT_ROOT / "models" / "model_metrics.json",
    "test_predictions_csv": PROJECT_ROOT / "models" / "test_predictions.csv",
    "alerts_db": PROJECT_ROOT / "data" / "processed" / "alerts.db",
}


def is_in_odisha(lat: float, lon: float) -> bool:
    """Validate whether coordinates fall within the Odisha geographic bounding box."""
    return (
        ODISHA_BBOX["min_lat"] <= float(lat) <= ODISHA_BBOX["max_lat"]
        and ODISHA_BBOX["min_lon"] <= float(lon) <= ODISHA_BBOX["max_lon"]
    )
