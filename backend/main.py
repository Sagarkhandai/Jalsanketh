"""JAL-SANKETH 2.0 FastAPI Backend — SIH 2026 (SIH26071) Odisha Weather Intelligence."""
from __future__ import annotations

import io
from typing import Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from backend.schemas.models import (
    AcknowledgeAlertRequest,
    IssueAdvisoryRequest,
    PredictRequest,
    SimulateRequest,
)
from backend.services.store import HISTORICAL_EVENTS, _df_to_records, get_store
from src.alerts import rainfall_category
from src.flood_risk import assess
from src.odisha.config import (
    HEAVY_RAIN_THRESHOLD_MM,
    ODISHA_BBOX,
    ODISHA_CENTER,
    ODISHA_DEFAULT_ZOOM,
    PROBLEM_STATEMENT_ID,
    PROJECT_ROOT,
    REGION_NAME,
    RISK_TIERS,
)

app = FastAPI(
    title="JAL-SANKETH 2.0 API",
    description="SIH26071 Localized Heavy-Rainfall Risk Prediction & Decision Support (Odisha)",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup_event() -> None:
    get_store()


@app.get("/api/health")
def health():
    store = get_store()
    return {
        "status": "ok",
        "ok": True,
        "region": REGION_NAME,
        "problem_statement": PROBLEM_STATEMENT_ID,
        "map_center": ODISHA_CENTER,
        "map_zoom": ODISHA_DEFAULT_ZOOM,
        "bbox": ODISHA_BBOX,
        "loaded_at_utc": store.loaded_at,
        "model_status": store.model_metrics.get("status"),
        "stations_count": len(store.stations_df),
        "supervised_rows": len(store.supervised_df),
        "test_rows": len(store.test_predictions_df),
        "hydrology_available": store.river_discharge is not None,
        "versions": store.model_metrics.get("versions", {}),
    }


@app.get("/api/stations")
def list_stations():
    store = get_store()
    return {
        "region": REGION_NAME,
        "center": ODISHA_CENTER,
        "bbox": ODISHA_BBOX,
        "count": len(store.stations_df),
        "stations": store.get_stations(),
        "historical_events": HISTORICAL_EVENTS,
    }


@app.get("/api/replay/dates")
def replay_dates():
    store = get_store()
    dates = store.get_replay_dates()
    return {
        "default_date": "2025-09-03",
        "count": len(dates),
        "dates": dates,
    }


@app.get("/api/dashboard/summary")
def dashboard_summary(
    mode: str = Query(default="replay", pattern="^(replay|live_nwp)$"),
    date: str = Query(default="2025-09-03"),
    refresh: bool = Query(default=False),
):
    store = get_store()
    if mode == "replay":
        try:
            return store.get_replay_for_date(date)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
    return store.fetch_live_nwp(force_refresh=refresh)


@app.get("/api/weather/live")
def weather_live_stitch(refresh: bool = Query(default=False)):
    store = get_store()
    return store.fetch_stitch_live_weather(force_refresh=refresh)


@app.get("/api/weather/historical")
def weather_historical_era5(eventId: str = Query(default="aug-2023")):
    store = get_store()
    return store.fetch_stitch_historical_era5(eventId)


@app.get("/api/weather/current")
def weather_current(station_id: Optional[str] = Query(default=None)):
    store = get_store()
    nwp = store.fetch_live_nwp(force_refresh=False)
    if station_id:
        match = [s for s in nwp["stations"] if s["location_id"] == station_id]
        if not match:
            raise HTTPException(status_code=404, detail=f"Station {station_id} not found")
        return {"mode": "live_nwp", "fetched_at": nwp["fetched_at"], "station": match[0]}
    return nwp


@app.get("/api/weather/forecast")
def weather_forecast(refresh: bool = Query(default=False)):
    store = get_store()
    return store.fetch_live_nwp(force_refresh=refresh)


@app.get("/api/weather/hourly")
def weather_hourly(station_id: str = Query(default="OD012")):
    store = get_store()
    try:
        return store.get_station_hourly_nwp(station_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.get("/api/historical")
def historical_analytics(
    station_id: Optional[str] = Query(default="ALL"),
    district: Optional[str] = Query(default="ALL"),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
):
    store = get_store()
    return store.get_historical_analytics(station_id, district, start_date, end_date)


@app.get("/api/historical/export")
def export_historical_csv(
    station_id: Optional[str] = Query(default="ALL"),
    district: Optional[str] = Query(default="ALL"),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
):
    store = get_store()
    imd = store.imd_daily_df.merge(
        store.stations_df[["location_id", "Station", "District", "Latitude", "Longitude"]],
        on="location_id",
        how="left",
    )
    if station_id and station_id != "ALL":
        imd = imd[imd["location_id"] == station_id]
    if district and district != "ALL":
        imd = imd[imd["District"] == district]
    if start_date:
        imd = imd[imd["target_date"] >= start_date]
    if end_date:
        imd = imd[imd["target_date"] <= end_date]

    buf = io.StringIO()
    imd.to_csv(buf, index=False)
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=odisha_historical_rainfall.csv"},
    )


@app.get("/api/models/metrics")
def model_metrics():
    store = get_store()
    preds = store.test_predictions_df
    scatter_rows = _df_to_records(
        preds[
            [
                "location_id",
                "Station",
                "District",
                "issue_date",
                "target_date",
                "target_mm",
                "predicted_mm",
                "score",
                "heavy_rain",
                "predicted_heavy",
            ]
        ]
    )
    return {
        "metrics": store.model_metrics,
        "roc_curve": store.roc_curve_points,
        "pr_curve": store.pr_curve_points,
        "residual_histogram": store.residual_histogram,
        "feature_importances": store.feature_importances,
        "test_scatter": scatter_rows,
        "feature_descriptions": {
            "Latitude": "NWDP monitoring station latitude (°N)",
            "Longitude": "NWDP monitoring station longitude (°E)",
            "temperature_mean": "24h prior station air temperature mean (°C, 07:00–06:00 IST)",
            "temperature_min": "24h prior station air temperature min (°C)",
            "temperature_max": "24h prior station air temperature max (°C)",
            "humidity_mean": "24h prior relative humidity mean (%)",
            "humidity_min": "24h prior relative humidity min (%)",
            "humidity_max": "24h prior relative humidity max (%)",
            "wind_speed_mean": "24h prior wind speed mean (km/h)",
            "wind_speed_min": "24h prior wind speed min (km/h)",
            "wind_speed_max": "24h prior wind speed max (km/h)",
            "wind_sin": "Mean sine of wind direction",
            "wind_cos": "Mean cosine of wind direction",
            "solar_mean": "24h prior solar radiation mean (W/m²)",
            "solar_min": "24h prior solar radiation min (W/m²)",
            "solar_max": "24h prior solar radiation max (W/m²)",
            "season_sin": "Seasonal day-of-year sine encoding",
            "season_cos": "Seasonal day-of-year cosine encoding",
        },
    }


@app.get("/api/models/predictions")
def model_predictions(
    issue_date: Optional[str] = Query(default=None),
    station_id: Optional[str] = Query(default=None),
):
    store = get_store()
    df = store.test_predictions_df
    if issue_date:
        df = df[df["issue_date"] == issue_date]
    if station_id and station_id != "ALL":
        df = df[df["location_id"] == station_id]
    return {"count": len(df), "predictions": _df_to_records(df)}


@app.get("/api/hydrology")
def hydrology_context():
    store = get_store()
    return {
        "terrain_verified": False,
        "terrain_status": "Unavailable — no verified Odisha DEM, HAND, slope, or imperviousness raster/CSV bundled.",
        "inundation_model_available": False,
        "river_discharge": store.river_discharge,
        "groundwater": store.groundwater,
        "provenance": store.hydrology_provenance,
    }


@app.get("/api/datasets")
def datasets_catalog():
    store = get_store()
    return store.get_datasets_catalog()


@app.get("/api/datasets/preview")
def dataset_preview(
    dataset: str = Query(default="supervised", pattern="^(supervised|imd_daily|test_predictions|stations)$"),
    station_id: Optional[str] = Query(default="ALL"),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
):
    store = get_store()
    mapping = {
        "supervised": store.supervised_df,
        "imd_daily": store.imd_daily_df,
        "test_predictions": store.test_predictions_df,
        "stations": store.stations_df,
    }
    df = mapping[dataset]
    if station_id and station_id != "ALL" and "location_id" in df.columns:
        df = df[df["location_id"] == station_id]
    total = len(df)
    page = df.iloc[offset : offset + limit]
    return {
        "dataset": dataset,
        "total_rows": total,
        "limit": limit,
        "offset": offset,
        "columns": list(df.columns),
        "rows": _df_to_records(page),
    }


@app.get("/api/datasets/export")
def dataset_export(dataset: str = Query(default="supervised", pattern="^(supervised|imd_daily|test_predictions|stations)$")):
    store = get_store()
    mapping = {
        "supervised": store.supervised_df,
        "imd_daily": store.imd_daily_df,
        "test_predictions": store.test_predictions_df,
        "stations": store.stations_df,
    }
    df = mapping[dataset]
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=odisha_{dataset}.csv"},
    )


@app.get("/api/alerts")
def get_alerts(
    mode: str = Query(default="replay", pattern="^(replay|live_nwp)$"),
    date: str = Query(default="2025-09-03"),
):
    store = get_store()
    if mode == "replay":
        try:
            data = store.get_replay_for_date(date)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
    else:
        data = store.fetch_live_nwp(force_refresh=False)

    return {
        "mode": mode,
        "advisories": data["advisories"],
        "issued_advisories": store.get_issued_advisories(),
        "acknowledgement_history": store.get_acknowledgement_history(),
        "rules": {
            "heavy_threshold_mm": HEAVY_RAIN_THRESHOLD_MM,
            "very_heavy_threshold_mm": 115.6,
            "extremely_heavy_threshold_mm": 204.5,
            "note": "Prototype weather advisories generated from documented IMD intensity thresholds. Never impersonates IMD, NDMA, or OSDMA.",
        },
    }


@app.post("/api/alerts/acknowledge")
def acknowledge_alert(req: AcknowledgeAlertRequest):
    store = get_store()
    ack = store.acknowledge_alert(req.alert_id, req.acknowledged_by, req.note)
    return {"status": "acknowledged", "acknowledgement": ack}


@app.post("/api/alerts/issue")
def issue_alert(req: IssueAdvisoryRequest):
    store = get_store()
    item = store.issue_advisory(req.title, req.region, req.severity, req.summary, req.source)
    return {"status": "issued", "advisory": item}


@app.post("/api/predict")
def predict_endpoint(req: PredictRequest):
    store = get_store()
    try:
        return store.run_prediction(req.mode, req.issue_date, req.station_id, req.features)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/simulate")
def simulate_endpoint(req: SimulateRequest):
    try:
        result = assess(
            rainfall_mm=req.rainfall_mm,
            hand_m=req.hand_m,
            slope_deg=req.slope_deg,
            impervious_fraction=req.impervious_fraction,
            antecedent_mm=req.antecedent_mm,
            soil_moisture_fraction=req.soil_moisture_fraction,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    r = req.rainfall_mm or 0.0
    h_contrib = None if req.hand_m is None else round(100 * 0.5 * min(1.0, max(0.0, 1.0 - req.hand_m / 10.0)), 2)
    s_contrib = None if req.slope_deg is None else round(100 * 0.25 * min(1.0, max(0.0, 1.0 - req.slope_deg / 10.0)), 2)
    i_contrib = None if req.impervious_fraction is None else round(100 * 0.25 * min(1.0, max(0.0, req.impervious_fraction)), 2)

    sweep = []
    for rain_step in range(0, 275, 25):
        step_res = assess(
            rainfall_mm=float(rain_step),
            hand_m=req.hand_m,
            slope_deg=req.slope_deg,
            impervious_fraction=req.impervious_fraction,
        )
        sweep.append(
            {
                "rainfall_mm": rain_step,
                "rainfall_hazard_index": round(step_res["rainfall_hazard_index"], 2) if step_res["rainfall_hazard_index"] is not None else None,
                "decision_support_index": round(step_res["decision_support_index"], 2) if step_res["decision_support_index"] is not None else None,
            }
        )

    idx = result["decision_support_index"] if result["decision_support_index"] is not None else result["rainfall_hazard_index"]
    tier = "Unavailable"
    if idx is not None:
        if idx >= 75:
            tier = "Critical"
        elif idx >= 50:
            tier = "High"
        elif idx >= 25:
            tier = "Moderate"
        else:
            tier = "Low"

    return {
        "hypothetical": True,
        "result": result,
        "risk_tier": tier,
        "tier_info": RISK_TIERS[tier],
        "rainfall_category": rainfall_category(r),
        "factor_contributions": {
            "rainfall_hazard_component": round(result["rainfall_hazard_index"], 2) if result["rainfall_hazard_index"] is not None else None,
            "hand_component_in_terrain": h_contrib,
            "slope_component_in_terrain": s_contrib,
            "impervious_component_in_terrain": i_contrib,
        },
        "sensitivity_curve": sweep,
        "formulas": {
            "rainfall_hazard_index": "100 * clip(rainfall_mm / 150, 0, 1)",
            "terrain_susceptibility_index": "100 * (0.50 * clip(1 - HAND_m/10, 0, 1) + 0.25 * clip(1 - slope_deg/10, 0, 1) + 0.25 * impervious_fraction)",
            "decision_support_index": "0.65 * rainfall_hazard_index + 0.35 * terrain_susceptibility_index (only when all terrain inputs are provided)",
        },
    }


@app.get("/api/resources")
def emergency_resources():
    return {
        "region": REGION_NAME,
        "shelter_inventory_status": "unavailable",
        "shelter_inventory_message": (
            "No verified Odisha authorized shelter inventory (with provenance, capacity, and elevation review) is bundled in this repository. "
            "In accordance with scientific safety rules, synthetic shelters are never generated."
        ),
        "reservoirs": [
            {
                "id": "hirakud-dam",
                "name": "Hirakud Reservoir & Spillway",
                "basin": "Upper Mahanadi",
                "totalGates": 64,
                "fullLevelFt": 630.0,
                "telemetryAvailable": False,
                "telemetryStatus": "Live reservoir stage and spillway gate feed unavailable (requires CWC / Odisha WRD feed)",
            },
            {
                "id": "naraj-barrage",
                "name": "Naraj Delta Barrage",
                "basin": "Mahanadi Delta",
                "totalGates": 32,
                "fullLevelFt": None,
                "telemetryAvailable": False,
                "telemetryStatus": "Live barrage pond level and discharge telemetry unavailable",
            },
            {
                "id": "jobra-headworks",
                "name": "Jobra Headworks & Anicut",
                "basin": "Cuttack–Kathajodi",
                "totalGates": 24,
                "fullLevelFt": None,
                "telemetryAvailable": False,
                "telemetryStatus": "Live headworks gauge feed unavailable",
            },
            {
                "id": "keonjhar-weir",
                "name": "Upper Baitarani Weir",
                "basin": "Upper Baitarani",
                "totalGates": 16,
                "fullLevelFt": None,
                "telemetryAvailable": False,
                "telemetryStatus": "Live tributary weir telemetry unavailable",
            },
        ],
        "official_links": [
            {
                "name": "India Meteorological Department (IMD) — Mausam",
                "url": "https://mausam.imd.gov.in/",
                "role": "Official cyclone, heavy rainfall, and weather warnings for India",
            },
            {
                "name": "IMD Meteorological Centre Bhubaneswar",
                "url": "https://mausam.imd.gov.in/bhubaneswar/",
                "role": "Odisha state-level daily weather bulletins and district-wise warnings",
            },
            {
                "name": "Odisha State Disaster Management Authority (OSDMA)",
                "url": "https://www.osdma.org/",
                "role": "State emergency operations, cyclone shelters, and flood response SOPs",
            },
            {
                "name": "National Disaster Management Authority (NDMA)",
                "url": "https://ndma.gov.in/",
                "role": "National flood guidelines and disaster preparedness advisories",
            },
            {
                "name": "National Water Data Portal (NWDP)",
                "url": "https://nwdp.nwic.gov.in/",
                "role": "Source of authentic Odisha telemetry and hydrological station observations",
            },
        ],
        "helplines": [
            {"agency": "National Emergency Number", "number": "112", "note": "Verified public emergency helpline"},
            {"agency": "Disaster Management / State EOC (India)", "number": "1070", "note": "State Emergency Operation Centre toll-free"},
            {"agency": "District Emergency Operation Centre", "number": "1077", "note": "District EOC toll-free"},
            {"agency": "Ambulance / Medical Emergency", "number": "108", "note": "Odisha emergency medical response"},
        ],
    }


FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"
if FRONTEND_DIST.exists() and (FRONTEND_DIST / "index.html").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        target = FRONTEND_DIST / full_path
        if target.is_file():
            return FileResponse(str(target))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
