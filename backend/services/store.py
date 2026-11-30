"""Cached data, model, hydrology, NWP, ERA5, and SQLite alert store for JAL-SANKETH 2.0."""
from __future__ import annotations

import hashlib
import json
import math
import sqlite3
import time
import warnings
from datetime import datetime, timezone
from functools import lru_cache
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from sklearn.metrics import precision_recall_curve, roc_curve

from src.alerts import rainfall_category
from src.flood_risk import assess
from src.forecast_loader import fetch_all, fetch_live_station_forecast
from src.odisha.config import (
    DATA_PATHS,
    EXTREMELY_HEAVY_RAIN_THRESHOLD_MM,
    HEAVY_RAIN_THRESHOLD_MM,
    VERY_HEAVY_RAIN_THRESHOLD_MM,
)
from src.odisha.train import FEATURES

STEP_HOURS = [-24, -18, -12, -6, 0, 6, 12, 18, 24, 36, 48]
STEP_LABELS = ["-24h", "-18h", "-12h", "-6h", "Current", "+6h", "+12h", "+18h", "+24h", "+36h", "+48h"]

FEATURED_STATION_IDS = {"OD002", "OD007", "OD011", "OD012", "OD016", "OD017", "OD023"}

DISTRICT_BASIN_MAP = {
    "SUNDARGARH": ("Brahmani–Ib", "Upper Ib Catchment"),
    "Baleshwar": ("Subarnarekha–Budhabalanga", "Northern Coastal Plain"),
    "KENDUJHAR": ("Baitarani", "Keonjhar Highlands"),
    "RAYAGADA": ("Nagavali–Vansadhara", "Southern Eastern Ghats"),
    "JAJAPUR": ("Baitarani–Brahmani", "Deltaic Plain"),
    "BARGARH": ("Mahanadi–Jira", "Hirakud Command Plain"),
    "GANJAM": ("Rushikulya", "Southern Coastal Delta"),
    "SAMBALPUR": ("Upper Mahanadi", "Hirakud Catchment"),
    "ANUGUL": ("Brahmani–Mahanadi", "Central Valley"),
    "JHARSUGUDA": ("Ib–Mahanadi", "Ib Tributary Basin"),
    "KHORDHA": ("Mahanadi–Daya", "Chilika–Khordha Corridor"),
    "MAYURBHANJ": ("Budhabalanga–Subarnarekha", "Simlipal Massif"),
    "Nabarangapur": ("Indravati–Sabari", "South-Western Plateau"),
    "SONAPUR": ("Middle Mahanadi–Tel", "Hariharjore Sub-basin"),
    "CUTTACK": ("Mahanadi Delta", "Naraj–Jobra Apex"),
    "BALANGIR": ("Tel–Suktel", "Western Upland"),
}

HISTORICAL_EVENTS = [
    {
        "id": "aug-2023",
        "title": "August 2023 Monsoon Trough",
        "dateLabel": "14 Aug 2023 · ERA5 Reanalysis",
        "startDate": "2023-08-12",
        "endDate": "2023-08-16",
        "peakHourPrefix": "2023-08-14T09",
        "basinFocus": "Upper Mahanadi & Sambalpur",
        "peakLocationCode": "OD017",
        "description": "Active monsoon trough across upper Mahanadi catchment and Sambalpur–Jharsuguda, retrieved from Open-Meteo ERA5 hourly reanalysis.",
    },
    {
        "id": "aug-2022",
        "title": "August 2022 Mahanadi Flood",
        "dateLabel": "15 Aug 2022 · ERA5 Reanalysis",
        "startDate": "2022-08-13",
        "endDate": "2022-08-17",
        "peakHourPrefix": "2022-08-15T11",
        "basinFocus": "Cuttack & Kendrapara Delta",
        "peakLocationCode": "OD023",
        "description": "Sustained basin-wide August 2022 monsoon episode across the Mahanadi distributaries, retrieved from Open-Meteo ERA5 reanalysis.",
    },
    {
        "id": "may-2021",
        "title": "Cyclone Yaas Landfall (2021)",
        "dateLabel": "26 May 2021 · ERA5 Reanalysis",
        "startDate": "2021-05-24",
        "endDate": "2021-05-28",
        "peakHourPrefix": "2021-05-26T09",
        "basinFocus": "Balasore & Baitarani Coast",
        "peakLocationCode": "OD002",
        "description": "Severe cyclonic storm landfall near Dhamra and Balasore on 26 May 2021, retrieved from Open-Meteo ERA5 reanalysis.",
    },
    {
        "id": "may-2019",
        "title": "Cyclone Fani Landfall (2019)",
        "dateLabel": "03 May 2019 · ERA5 Reanalysis",
        "startDate": "2019-05-01",
        "endDate": "2019-05-05",
        "peakHourPrefix": "2019-05-03T08",
        "basinFocus": "Khordha–Puri Corridor",
        "peakLocationCode": "OD016",
        "description": "Extremely severe cyclonic storm landfall along the Puri–Khordha coastline on 3 May 2019, retrieved from Open-Meteo ERA5 reanalysis.",
    },
]


def _world_pos(lat: float, lon: float) -> List[float]:
    z = (20.45 - lat) * 6.8
    coast_x = 16.5 - z * 0.45 + math.sin(z * 0.24) * 1.25
    x = min((lon - 84.75) * 6.8, coast_x - 1.2)
    return [round(float(x), 2), round(float(z), 2)]


def _clean_record(rec: Dict[str, Any]) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for k, v in rec.items():
        if isinstance(v, (float, np.floating)):
            out[k] = None if (math.isnan(v) or math.isinf(v)) else float(v)
        elif isinstance(v, (int, np.integer)):
            out[k] = int(v)
        elif isinstance(v, pd.Timestamp):
            out[k] = v.isoformat()
        elif pd.isna(v) if not isinstance(v, (list, dict, np.ndarray)) else False:
            out[k] = None
        else:
            out[k] = v
    return out


def _df_to_records(df: pd.DataFrame) -> List[Dict[str, Any]]:
    if df.empty:
        return []
    return [_clean_record(r) for r in df.to_dict(orient="records")]


def _risk_from_rainfall(mm: Optional[float]) -> str:
    if mm is None or (isinstance(mm, float) and math.isnan(mm)):
        return "Unavailable"
    if mm >= EXTREMELY_HEAVY_RAIN_THRESHOLD_MM:
        return "Critical"
    if mm >= VERY_HEAVY_RAIN_THRESHOLD_MM:
        return "High"
    if mm >= 15.6:
        return "Moderate"
    return "Low"


def _rolling_24h_series(hourly_precip: List[Any], center_idx: int) -> List[Dict[str, Any]]:
    out = []
    n = len(hourly_precip)
    for offset, label in zip(STEP_HOURS, STEP_LABELS):
        end_idx = max(0, min(n - 1, center_idx + offset))
        start_idx = max(0, end_idx - 23)
        total = 0.0
        for i in range(start_idx, end_idx + 1):
            val = hourly_precip[i]
            if isinstance(val, (int, float)) and math.isfinite(val):
                total += float(val)
        out.append(
            {
                "hourOffset": offset,
                "label": label,
                "rainfall24hMm": round(total, 1),
                "isForecast": offset > 0,
            }
        )
    return out


class DataStore:
    """Singleton container holding authentic Odisha datasets, models, and alert state."""

    def __init__(self) -> None:
        self.loaded_at = datetime.now(timezone.utc).isoformat()
        self.stations_df = pd.read_csv(DATA_PATHS["stations_csv"])
        self.supervised_df = pd.read_csv(DATA_PATHS["supervised_csv"])
        self.imd_daily_df = pd.read_csv(DATA_PATHS["imd_daily_csv"])
        self.test_predictions_df = pd.read_csv(DATA_PATHS["test_predictions_csv"])
        self.model_metrics = json.loads(DATA_PATHS["model_metrics_json"].read_text(encoding="utf-8"))
        self.provenance = json.loads(DATA_PATHS["provenance_json"].read_text(encoding="utf-8"))

        self.river_discharge = (
            json.loads(DATA_PATHS["river_discharge_json"].read_text(encoding="utf-8"))
            if DATA_PATHS["river_discharge_json"].exists()
            else None
        )
        self.groundwater = (
            json.loads(DATA_PATHS["groundwater_json"].read_text(encoding="utf-8"))
            if DATA_PATHS["groundwater_json"].exists()
            else None
        )
        self.hydrology_provenance = (
            json.loads(DATA_PATHS["hydrology_provenance_json"].read_text(encoding="utf-8"))
            if DATA_PATHS["hydrology_provenance_json"].exists()
            else None
        )

        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            self.model_bundle = joblib.load(DATA_PATHS["model_joblib"])

        self.live_nwp_cache: Dict[str, Any] = {
            "summary": [],
            "hourly": pd.DataFrame(),
            "fetched_at": None,
            "error": None,
        }
        self.stitch_live_cache: Dict[str, Any] = {"expires_at": 0.0, "payload": None}
        self.era5_cache: Dict[str, Dict[str, Any]] = {}
        self._init_alerts_db()
        self._precompute_ml_artifacts()

    def _init_alerts_db(self) -> None:
        db_path = DATA_PATHS["alerts_db"]
        db_path.parent.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(db_path) as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS alert_acknowledgements (
                    alert_id TEXT PRIMARY KEY,
                    acknowledged_by TEXT NOT NULL,
                    note TEXT,
                    acknowledged_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS issued_advisories (
                    alert_id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    region TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    source TEXT NOT NULL,
                    issued_at TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def _precompute_ml_artifacts(self) -> None:
        y_true = self.test_predictions_df["heavy_rain"].to_numpy()
        y_score = self.test_predictions_df["score"].to_numpy()
        y_mm = self.test_predictions_df["target_mm"].to_numpy()
        y_pred_mm = self.test_predictions_df["predicted_mm"].to_numpy()

        if len(np.unique(y_true)) == 2:
            fpr, tpr, roc_th = roc_curve(y_true, y_score)
            self.roc_curve_points = [
                {
                    "fpr": round(float(x), 4),
                    "tpr": round(float(y), 4),
                    "threshold": round(float(t), 5) if np.isfinite(t) else 1.0,
                }
                for x, y, t in zip(fpr, tpr, roc_th)
            ]
            prec, rec, pr_th = precision_recall_curve(y_true, y_score)
            step = max(1, len(prec) // 80)
            indices = sorted(set(list(range(0, len(prec), step)) + [len(prec) - 1]))
            self.pr_curve_points = [
                {
                    "recall": round(float(rec[i]), 4),
                    "precision": round(float(prec[i]), 4),
                    "threshold": round(float(pr_th[i]), 5) if i < len(pr_th) else 1.0,
                }
                for i in indices
            ]
        else:
            self.roc_curve_points = []
            self.pr_curve_points = []

        residuals = y_pred_mm - y_mm
        hist_counts, hist_edges = np.histogram(residuals, bins=18)
        self.residual_histogram = [
            {
                "bin_label": f"{hist_edges[i]:.1f} to {hist_edges[i+1]:.1f}",
                "bin_mid": round(float((hist_edges[i] + hist_edges[i + 1]) / 2), 2),
                "count": int(hist_counts[i]),
            }
            for i in range(len(hist_counts))
        ]

        clf_pipe = self.model_bundle["classifier"]
        reg_pipe = self.model_bundle["regressor"]
        imp = clf_pipe.named_steps["simpleimputer"]
        feat_names = list(imp.get_feature_names_out(self.model_bundle["features"]))
        xgb_clf = clf_pipe.named_steps["xgbclassifier"]
        ridge_reg = reg_pipe.named_steps["ridge"]

        self.feature_importances = sorted(
            [
                {
                    "feature": str(name),
                    "xgb_importance": round(float(imp_val), 5),
                    "ridge_std_coef": round(float(coef_val), 5),
                    "ridge_abs_coef": round(float(abs(coef_val)), 5),
                }
                for name, imp_val, coef_val in zip(feat_names, xgb_clf.feature_importances_, ridge_reg.coef_)
            ],
            key=lambda x: x["xgb_importance"],
            reverse=True,
        )

    def get_stations(self) -> List[Dict[str, Any]]:
        imd_stats = (
            self.imd_daily_df.groupby("location_id")["target_mm"]
            .agg(
                imd_days="count",
                mean_2025_mm="mean",
                max_2025_mm="max",
                total_2025_mm="sum",
                heavy_days_2025=lambda s: int((s >= HEAVY_RAIN_THRESHOLD_MM).sum()),
            )
            .reset_index()
        )
        sup_stats = (
            self.supervised_df.groupby("location_id")
            .agg(
                supervised_rows=("issue_date", "count"),
                mean_temp_c=("temperature_mean", "mean"),
                mean_humidity_pct=("humidity_mean", "mean"),
            )
            .reset_index()
        )
        merged = self.stations_df.merge(imd_stats, on="location_id", how="left").merge(
            sup_stats, on="location_id", how="left"
        )
        merged = merged.rename(
            columns={
                "Station": "name",
                "Latitude": "latitude",
                "Longitude": "longitude",
                "District": "district",
            }
        )
        records = _df_to_records(merged)
        for rec in records:
            basin, sub = DISTRICT_BASIN_MAP.get(rec["district"], ("Odisha Basin", rec["district"]))
            rec["basin"] = basin
            rec["sub_basin"] = sub
            rec["world_pos"] = _world_pos(rec["latitude"], rec["longitude"])
            rec["is_featured"] = rec["location_id"] in FEATURED_STATION_IDS
        return records

    def _fetch_openmeteo_batch_stitch(self, url: str, target_hour_prefix: Optional[str] = None) -> Dict[str, Any]:
        sess = requests.Session()
        sess.mount(
            "https://",
            HTTPAdapter(
                max_retries=Retry(
                    total=2,
                    backoff_factor=0.6,
                    status_forcelist=[429, 500, 502, 503, 504],
                    allowed_methods=["GET"],
                )
            ),
        )
        r = sess.get(url, headers={"User-Agent": "JalSanketh-Odisha/2.0"}, timeout=(6, 20))
        r.raise_for_status()
        raw = r.json()
        items = raw if isinstance(raw, list) else [raw]
        stations_out: Dict[str, Any] = {}

        for idx, (_, row) in enumerate(self.stations_df.iterrows()):
            if idx >= len(items):
                break
            item = items[idx]
            hourly = item.get("hourly") or {}
            times = hourly.get("time") or []
            if not times:
                continue

            precip = hourly.get("precipitation") or []
            temps = hourly.get("temperature_2m") or []
            hums = hourly.get("relative_humidity_2m") or []
            press = hourly.get("surface_pressure") or []
            winds = hourly.get("wind_speed_10m") or []
            soils = hourly.get("soil_moisture_0_to_7cm") or []

            center_idx = min(24, max(0, len(times) - 1))
            current = item.get("current") or {}
            if current.get("time"):
                prefix = str(current["time"])[:13]
                for i, t in enumerate(times):
                    if str(t).startswith(prefix):
                        center_idx = i
                        break
            elif target_hour_prefix:
                for i, t in enumerate(times):
                    if str(t).startswith(target_hour_prefix):
                        center_idx = i
                        break

            def _pick(cur_key: str, arr: List[Any], ndigits: int = 1) -> Optional[float]:
                val = current.get(cur_key)
                if not isinstance(val, (int, float)) or not math.isfinite(val):
                    val = arr[center_idx] if center_idx < len(arr) else None
                if isinstance(val, (int, float)) and math.isfinite(val):
                    return round(float(val), ndigits)
                return None

            raw_soil = soils[center_idx] if center_idx < len(soils) else None
            soil_pct = round(float(raw_soil) * 100.0, 1) if isinstance(raw_soil, (int, float)) and math.isfinite(raw_soil) else None
            elev = item.get("elevation")
            elev_m = round(float(elev)) if isinstance(elev, (int, float)) and math.isfinite(elev) else 50

            stations_out[row["location_id"]] = {
                "tempC": _pick("temperature_2m", temps, 1),
                "humidityPct": _pick("relative_humidity_2m", hums, 0),
                "pressureHpa": _pick("surface_pressure", press, 1),
                "windKmh": _pick("wind_speed_10m", winds, 0),
                "soilMoisturePct": soil_pct,
                "elevationM": elev_m,
                "hourlyTrajectoryMm": _rolling_24h_series(precip, center_idx),
            }
        return stations_out

    def fetch_stitch_live_weather(self, force_refresh: bool = False) -> Dict[str, Any]:
        now = time.time()
        if not force_refresh and self.stitch_live_cache["payload"] and now < self.stitch_live_cache["expires_at"]:
            return self.stitch_live_cache["payload"]

        lats = ",".join(f"{float(r['Latitude']):.4f}" for _, r in self.stations_df.iterrows())
        lons = ",".join(f"{float(r['Longitude']):.4f}" for _, r in self.stations_df.iterrows())
        url = (
            f"https://api.open-meteo.com/v1/forecast?latitude={lats}&longitude={lons}"
            "&current=temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,precipitation"
            "&hourly=precipitation,temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,soil_moisture_0_to_7cm"
            "&past_days=2&forecast_days=3&timezone=Asia%2FKolkata"
        )
        try:
            stations = self._fetch_openmeteo_batch_stitch(url)
            if not stations:
                raise ValueError("No station records returned from Open-Meteo")
            payload = {
                "available": True,
                "source": "Open-Meteo ECMWF/GFS Live Feed",
                "fetchedAt": datetime.now(timezone.utc).isoformat(),
                "stations": stations,
            }
            self.stitch_live_cache = {"expires_at": now + 600.0, "payload": payload}
            return payload
        except Exception as exc:
            return {
                "available": False,
                "source": "Open-Meteo ECMWF/GFS Live Feed",
                "error": str(exc),
                "stations": {},
            }

    def fetch_stitch_historical_era5(self, event_id: str) -> Dict[str, Any]:
        ev = next((e for e in HISTORICAL_EVENTS if e["id"] == event_id), HISTORICAL_EVENTS[0])
        if ev["id"] in self.era5_cache:
            return self.era5_cache[ev["id"]]

        lats = ",".join(f"{float(r['Latitude']):.4f}" for _, r in self.stations_df.iterrows())
        lons = ",".join(f"{float(r['Longitude']):.4f}" for _, r in self.stations_df.iterrows())
        url = (
            f"https://archive-api.open-meteo.com/v1/archive?latitude={lats}&longitude={lons}"
            f"&start_date={ev['startDate']}&end_date={ev['endDate']}"
            "&hourly=precipitation,temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,soil_moisture_0_to_7cm"
            "&timezone=Asia%2FKolkata"
        )
        try:
            stations = self._fetch_openmeteo_batch_stitch(url, target_hour_prefix=ev["peakHourPrefix"])
            if not stations:
                raise ValueError("No historical ERA5 records returned")
            payload = {
                "available": True,
                "source": "Open-Meteo ERA5 Reanalysis Archive",
                "eventId": ev["id"],
                "eventDate": ev["dateLabel"],
                "fetchedAt": datetime.now(timezone.utc).isoformat(),
                "stations": stations,
            }
            self.era5_cache[ev["id"]] = payload
            return payload
        except Exception as exc:
            return {
                "available": False,
                "source": "Open-Meteo ERA5 Reanalysis Archive",
                "eventId": ev["id"],
                "error": str(exc),
                "stations": {},
            }

    def get_replay_dates(self) -> List[Dict[str, Any]]:
        grp = (
            self.test_predictions_df.groupby(["issue_date", "target_date"])
            .agg(
                station_count=("location_id", "count"),
                max_observed_mm=("target_mm", "max"),
                mean_observed_mm=("target_mm", "mean"),
                max_predicted_mm=("predicted_mm", "max"),
                heavy_observed=("heavy_rain", "sum"),
                heavy_predicted=("predicted_heavy", "sum"),
            )
            .reset_index()
            .sort_values("issue_date")
        )
        return _df_to_records(grp)

    def get_replay_for_date(self, issue_date: str) -> Dict[str, Any]:
        day = self.test_predictions_df[self.test_predictions_df["issue_date"] == issue_date].copy()
        if day.empty:
            raise ValueError(f"No holdout replay predictions available for issue_date={issue_date}")

        sup_day = self.supervised_df[self.supervised_df["issue_date"] == issue_date][
            [
                "location_id",
                "temperature_mean",
                "humidity_mean",
                "wind_speed_mean",
                "solar_mean",
                "issue_time_ist",
                "feature_cutoff_ist",
                "target_end_ist",
            ]
        ]
        merged = self.stations_df.merge(
            day,
            on=["location_id", "Station", "District", "Latitude", "Longitude", "grid_latitude", "grid_longitude"],
            how="left",
        ).merge(sup_day, on="location_id", how="left")

        records = []
        for _, row in merged.iterrows():
            has_data = pd.notna(row.get("predicted_mm"))
            pred_mm = float(row["predicted_mm"]) if has_data else None
            obs_mm = float(row["target_mm"]) if pd.notna(row.get("target_mm")) else None
            score = float(row["score"]) if pd.notna(row.get("score")) else None
            records.append(
                _clean_record(
                    {
                        "location_id": row["location_id"],
                        "name": row["Station"],
                        "district": row["District"],
                        "latitude": row["Latitude"],
                        "longitude": row["Longitude"],
                        "grid_latitude": row["grid_latitude"],
                        "grid_longitude": row["grid_longitude"],
                        "status": "available" if has_data else "unavailable",
                        "issue_date": issue_date,
                        "target_date": row["target_date"] if has_data else None,
                        "predicted_mm": pred_mm,
                        "observed_mm": obs_mm,
                        "heavy_score": score,
                        "predicted_heavy": int(row["predicted_heavy"]) if has_data else None,
                        "observed_heavy": int(row["heavy_rain"]) if has_data else None,
                        "intensity_category": rainfall_category(pred_mm),
                        "observed_category": rainfall_category(obs_mm),
                        "risk_tier": _risk_from_rainfall(pred_mm),
                        "temperature_c": row.get("temperature_mean"),
                        "humidity_pct": row.get("humidity_mean"),
                        "wind_speed_kmh": row.get("wind_speed_mean"),
                        "solar_wm2": row.get("solar_mean"),
                        "source": "Supervised ML (XGBoost + Ridge) vs IMD 0.25° Grid",
                        "validity_period": f"{issue_date} 08:30 IST → {row['target_date']} 08:30 IST" if has_data else "Station inputs missing on issue date",
                    }
                )
            )

        avail = [r for r in records if r["status"] == "available"]
        pred_vals = [r["predicted_mm"] for r in avail if r["predicted_mm"] is not None]
        obs_vals = [r["observed_mm"] for r in avail if r["observed_mm"] is not None]

        intensity_counts: Dict[str, int] = {}
        for r in avail:
            cat = r["intensity_category"]
            intensity_counts[cat] = intensity_counts.get(cat, 0) + 1

        district_ranking = (
            day.groupby("District")
            .agg(
                station_count=("location_id", "count"),
                max_predicted_mm=("predicted_mm", "max"),
                mean_predicted_mm=("predicted_mm", "mean"),
                max_observed_mm=("target_mm", "max"),
            )
            .reset_index()
            .sort_values("max_observed_mm", ascending=False)
        )

        advisories = []
        for r in avail:
            if (r["observed_mm"] is not None and r["observed_mm"] >= HEAVY_RAIN_THRESHOLD_MM) or (
                r["predicted_mm"] is not None and r["predicted_mm"] >= HEAVY_RAIN_THRESHOLD_MM
            ):
                trigger_mm = max(r["predicted_mm"] or 0.0, r["observed_mm"] or 0.0)
                key = f"replay|{issue_date}|{r['location_id']}"
                advisories.append(
                    {
                        "alert_id": hashlib.sha256(key.encode()).hexdigest()[:16],
                        "location_id": r["location_id"],
                        "location": r["name"],
                        "district": r["district"],
                        "mode": "Historical ML Replay (Retrospective)",
                        "severity": rainfall_category(trigger_mm),
                        "predicted_mm": r["predicted_mm"],
                        "observed_mm": r["observed_mm"],
                        "heavy_score": r["heavy_score"],
                        "trigger": (
                            f"Observed IMD grid {r['observed_mm']:.1f} mm ≥ 64.5 mm (Classifier missed event: score {r['heavy_score']:.4f})"
                            if (r["predicted_mm"] or 0.0) < HEAVY_RAIN_THRESHOLD_MM
                            else f"Predicted {r['predicted_mm']:.1f} mm ≥ 64.5 mm"
                        ),
                        "issued_at": f"{issue_date} 08:30 IST",
                        "valid_to": f"{r['target_date']} 08:30 IST",
                        "precaution": "Historical case study only. Never use retrospective replay for active warnings.",
                        "status": "Research-prototype retrospective advisory",
                    }
                )

        advisories = self._attach_acknowledgements(advisories)

        return {
            "mode": "replay",
            "issue_date": issue_date,
            "target_date": avail[0]["target_date"] if avail else None,
            "kpis": {
                "total_stations": len(self.stations_df),
                "active_stations": len(avail),
                "districts_covered": int(self.stations_df["District"].nunique()),
                "max_predicted_mm": round(max(pred_vals), 2) if pred_vals else None,
                "avg_predicted_mm": round(sum(pred_vals) / len(pred_vals), 2) if pred_vals else None,
                "max_observed_mm": round(max(obs_vals), 2) if obs_vals else None,
                "heavy_classifier_flags": sum(1 for r in avail if r["predicted_heavy"] == 1),
                "heavy_observed_events": sum(1 for r in avail if r["observed_heavy"] == 1),
                "exceeding_threshold_count": sum(1 for r in avail if (r["predicted_mm"] or 0) >= HEAVY_RAIN_THRESHOLD_MM),
                "prototype_advisories_count": len(advisories),
                "model_status": self.model_metrics["status"],
            },
            "stations": records,
            "intensity_distribution": [{"category": k, "count": v} for k, v in intensity_counts.items()],
            "district_ranking": _df_to_records(district_ranking),
            "advisories": advisories,
        }

    def fetch_live_nwp(self, force_refresh: bool = False) -> Dict[str, Any]:
        if not force_refresh and self.live_nwp_cache["fetched_at"] is not None:
            age_sec = (datetime.now(timezone.utc) - self.live_nwp_cache["fetched_at"]).total_seconds()
            if age_sec < 900 and self.live_nwp_cache["summary"]:
                return self._build_nwp_response(cached=True)

        locs = [
            {
                "location_id": r["location_id"],
                "name": r["Station"],
                "latitude": float(r["Latitude"]),
                "longitude": float(r["Longitude"]),
                "district": r["District"],
            }
            for _, r in self.stations_df.iterrows()
        ]
        summary_df, hourly_df = fetch_all(locations=locs)
        records = _df_to_records(summary_df)

        for rec in records:
            lid = rec["location_id"]
            if not hourly_df.empty and "location_id" in hourly_df.columns:
                sub = hourly_df[hourly_df["location_id"] == lid]
                if not sub.empty:
                    rec["temp_mean_c"] = round(float(sub["temperature_2m"].mean()), 1)
                    rec["temp_max_c"] = round(float(sub["temperature_2m"].max()), 1)
                    rec["temp_min_c"] = round(float(sub["temperature_2m"].min()), 1)
                    rec["humidity_mean_pct"] = round(float(sub["relative_humidity_2m"].mean()), 1)
                    rec["pressure_mean_hpa"] = round(float(sub["surface_pressure"].mean()), 1)
                    rec["wind_speed_max_kmh"] = round(float(sub["wind_speed_10m"].max()), 1)
                    rec["wind_dir_deg"] = round(float(sub["wind_direction_10m"].iloc[0]), 0)
            mm = rec.get("rainfall_mm")
            rec["intensity_category"] = rainfall_category(mm)
            rec["risk_tier"] = _risk_from_rainfall(mm)

        self.live_nwp_cache = {
            "summary": records,
            "hourly": hourly_df,
            "fetched_at": datetime.now(timezone.utc),
            "error": None if any(r.get("status") == "available" for r in records) else "All Open-Meteo station requests failed or timed out.",
        }
        return self._build_nwp_response(cached=False)

    def _build_nwp_response(self, cached: bool) -> Dict[str, Any]:
        records = self.live_nwp_cache["summary"]
        avail = [r for r in records if r.get("status") == "available"]
        rains = [r["rainfall_mm"] for r in avail if r.get("rainfall_mm") is not None]
        advisories = []
        for r in avail:
            if (r.get("rainfall_mm") or 0.0) >= HEAVY_RAIN_THRESHOLD_MM:
                key = f"nwp|{r.get('window_start')}|{r['location_id']}"
                advisories.append(
                    {
                        "alert_id": hashlib.sha256(key.encode()).hexdigest()[:16],
                        "location_id": r["location_id"],
                        "location": r["name"],
                        "district": r.get("district", ""),
                        "mode": "Live NWP (Open-Meteo)",
                        "severity": rainfall_category(r["rainfall_mm"]),
                        "predicted_mm": r["rainfall_mm"],
                        "observed_mm": None,
                        "heavy_score": None,
                        "trigger": f"Open-Meteo 24h NWP forecast {r['rainfall_mm']:.1f} mm ≥ 64.5 mm",
                        "issued_at": str(r.get("retrieved_at", "")),
                        "valid_to": str(r.get("window_end", "")),
                        "precaution": "Prototype NWP advisory only. Monitor official IMD Mausam and OSDMA warnings.",
                        "status": "Prototype advisory — not an official warning",
                    }
                )
        advisories = self._attach_acknowledgements(advisories)

        return {
            "mode": "live_nwp",
            "cached": cached,
            "fetched_at": self.live_nwp_cache["fetched_at"].isoformat() if self.live_nwp_cache["fetched_at"] else None,
            "error": self.live_nwp_cache["error"],
            "note": "External Open-Meteo NWP forecast. Kept strictly separate from supervised ML outputs (live NWDP telemetry not connected).",
            "kpis": {
                "total_stations": len(self.stations_df),
                "active_stations": len(avail),
                "districts_covered": int(self.stations_df["District"].nunique()),
                "max_forecast_mm": round(max(rains), 2) if rains else None,
                "avg_forecast_mm": round(sum(rains) / len(rains), 2) if rains else None,
                "exceeding_threshold_count": sum(1 for x in rains if x >= HEAVY_RAIN_THRESHOLD_MM),
                "prototype_advisories_count": len(advisories),
            },
            "stations": records,
            "advisories": advisories,
        }

    def get_station_hourly_nwp(self, station_id: str) -> Dict[str, Any]:
        row = self.stations_df[self.stations_df["location_id"] == station_id]
        if row.empty:
            raise ValueError(f"Unknown station_id: {station_id}")
        rec = row.iloc[0]
        try:
            df, retrieved, glat, glon = fetch_live_station_forecast(float(rec["Latitude"]), float(rec["Longitude"]))
            df_out = df.copy()
            df_out["time"] = df_out["time"].dt.strftime("%Y-%m-%dT%H:%M:%SZ")
            return {
                "status": "available",
                "station_id": station_id,
                "station": rec["Station"],
                "district": rec["District"],
                "grid_latitude": glat,
                "grid_longitude": glon,
                "retrieved_at": retrieved.isoformat(),
                "source": "Open-Meteo Hourly NWP (UTC)",
                "hourly": _df_to_records(df_out),
            }
        except Exception as exc:
            return {
                "status": "unavailable",
                "station_id": station_id,
                "station": rec["Station"],
                "district": rec["District"],
                "error": str(exc),
                "hourly": [],
            }

    def _attach_acknowledgements(self, advisories: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        if not advisories:
            return advisories
        with sqlite3.connect(DATA_PATHS["alerts_db"]) as conn:
            rows = conn.execute("SELECT alert_id, acknowledged_by, note, acknowledged_at FROM alert_acknowledgements").fetchall()
        ack_map = {r[0]: {"acknowledged_by": r[1], "note": r[2], "acknowledged_at": r[3]} for r in rows}
        for adv in advisories:
            ack = ack_map.get(adv["alert_id"])
            adv["acknowledged"] = ack is not None
            adv["acknowledgement"] = ack
        return advisories

    def acknowledge_alert(self, alert_id: str, acknowledged_by: str, note: Optional[str]) -> Dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        with sqlite3.connect(DATA_PATHS["alerts_db"]) as conn:
            conn.execute(
                """
                INSERT INTO alert_acknowledgements (alert_id, acknowledged_by, note, acknowledged_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(alert_id) DO UPDATE SET
                    acknowledged_by=excluded.acknowledged_by,
                    note=excluded.note,
                    acknowledged_at=excluded.acknowledged_at
                """,
                (alert_id, acknowledged_by, note, now),
            )
            conn.commit()
        return {"alert_id": alert_id, "acknowledged_by": acknowledged_by, "note": note, "acknowledged_at": now}

    def issue_advisory(self, title: str, region: str, severity: str, summary: str, source: str) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        key = f"issued|{title}|{region}|{now.isoformat()}"
        alert_id = "ADV-" + hashlib.sha256(key.encode()).hexdigest()[:10].upper()
        issued_at = now.strftime("%Y-%m-%d %H:%M UTC")
        with sqlite3.connect(DATA_PATHS["alerts_db"]) as conn:
            conn.execute(
                """
                INSERT INTO issued_advisories (alert_id, title, region, severity, summary, source, issued_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (alert_id, title, region, severity, summary, source, issued_at),
            )
            conn.commit()
        return {
            "alert_id": alert_id,
            "title": title,
            "region": region,
            "severity": severity,
            "summary": summary,
            "source": source,
            "issued_at": issued_at,
            "acknowledged": False,
        }

    def get_issued_advisories(self) -> List[Dict[str, Any]]:
        with sqlite3.connect(DATA_PATHS["alerts_db"]) as conn:
            rows = conn.execute(
                "SELECT alert_id, title, region, severity, summary, source, issued_at FROM issued_advisories ORDER BY rowid DESC"
            ).fetchall()
        items = [
            {
                "alert_id": r[0],
                "title": r[1],
                "region": r[2],
                "severity": r[3],
                "summary": r[4],
                "source": r[5],
                "issued_at": r[6],
            }
            for r in rows
        ]
        return self._attach_acknowledgements(items)

    def get_acknowledgement_history(self) -> List[Dict[str, Any]]:
        with sqlite3.connect(DATA_PATHS["alerts_db"]) as conn:
            rows = conn.execute(
                "SELECT alert_id, acknowledged_by, note, acknowledged_at FROM alert_acknowledgements ORDER BY acknowledged_at DESC"
            ).fetchall()
        return [
            {"alert_id": r[0], "acknowledged_by": r[1], "note": r[2], "acknowledged_at": r[3]}
            for r in rows
        ]

    def get_historical_analytics(
        self,
        station_id: Optional[str] = None,
        district: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        imd = self.imd_daily_df.merge(
            self.stations_df[["location_id", "Station", "District", "Latitude", "Longitude"]],
            on="location_id",
            how="left",
        )
        sup = self.supervised_df.copy()

        if station_id and station_id != "ALL":
            imd = imd[imd["location_id"] == station_id]
            sup = sup[sup["location_id"] == station_id]
        if district and district != "ALL":
            imd = imd[imd["District"] == district]
            sup = sup[sup["District"] == district]
        if start_date:
            imd = imd[imd["target_date"] >= start_date]
            sup = sup[sup["issue_date"] >= start_date]
        if end_date:
            imd = imd[imd["target_date"] <= end_date]
            sup = sup[sup["issue_date"] <= end_date]

        if imd.empty:
            return {
                "summary": {"records": 0},
                "daily_series": [],
                "monthly_totals": [],
                "seasonal_breakdown": [],
                "extreme_events": [],
                "station_comparison": [],
                "missing_coverage": [],
            }

        imd["dt"] = pd.to_datetime(imd["target_date"])
        imd["month"] = imd["dt"].dt.strftime("%Y-%m")
        imd["month_num"] = imd["dt"].dt.month

        def season_name(m: int) -> str:
            if m in (1, 2):
                return "Winter (Jan-Feb)"
            if m in (3, 4, 5):
                return "Pre-Monsoon (Mar-May)"
            if m in (6, 7, 8, 9):
                return "SW Monsoon (Jun-Sep)"
            return "Post-Monsoon (Oct-Dec)"

        imd["season"] = imd["month_num"].map(season_name)

        daily_rain = (
            imd.groupby("target_date")["target_mm"]
            .agg(mean_mm="mean", max_mm="max", total_mm="sum")
            .reset_index()
            .sort_values("target_date")
        )
        if not sup.empty:
            daily_met = (
                sup.groupby("issue_date")
                .agg(
                    temp_mean=("temperature_mean", "mean"),
                    humidity_mean=("humidity_mean", "mean"),
                    wind_mean=("wind_speed_mean", "mean"),
                    solar_mean=("solar_mean", "mean"),
                )
                .reset_index()
                .rename(columns={"issue_date": "target_date"})
            )
            daily_series = daily_rain.merge(daily_met, on="target_date", how="left")
        else:
            daily_series = daily_rain

        monthly = (
            imd.groupby("month")
            .agg(
                mean_daily_mm=("target_mm", "mean"),
                max_daily_mm=("target_mm", "max"),
                mean_station_total_mm=("target_mm", lambda s: float(s.sum()) / max(1, imd.loc[s.index, "location_id"].nunique())),
                heavy_station_days=("target_mm", lambda s: int((s >= HEAVY_RAIN_THRESHOLD_MM).sum())),
            )
            .reset_index()
            .sort_values("month")
        )

        seasonal = (
            imd.groupby("season")
            .agg(
                mean_mm=("target_mm", "mean"),
                max_mm=("target_mm", "max"),
                heavy_events=("target_mm", lambda s: int((s >= HEAVY_RAIN_THRESHOLD_MM).sum())),
                station_days=("target_mm", "count"),
            )
            .reset_index()
        )

        extremes = (
            imd[imd["target_mm"] >= 35.6]
            .sort_values("target_mm", ascending=False)
            .head(50)
            [["target_date", "location_id", "Station", "District", "target_mm"]]
        )

        station_comp = (
            imd.groupby(["location_id", "Station", "District"])
            .agg(
                total_mm=("target_mm", "sum"),
                mean_mm=("target_mm", "mean"),
                max_mm=("target_mm", "max"),
                heavy_days=("target_mm", lambda s: int((s >= HEAVY_RAIN_THRESHOLD_MM).sum())),
                rainy_days=("target_mm", lambda s: int((s >= 2.5).sum())),
            )
            .reset_index()
            .sort_values("total_mm", ascending=False)
        )

        cov = (
            self.supervised_df.groupby(["location_id", "Station", "District"])
            .agg(
                usable_days=("issue_date", "count"),
                missing_wind=("wind_speed_mean", lambda s: int(s.isna().sum())),
                missing_solar=("solar_mean", lambda s: int(s.isna().sum())),
            )
            .reset_index()
        )
        cov["coverage_pct"] = (cov["usable_days"] / 365.0 * 100.0).round(1)

        return {
            "summary": {
                "imd_station_days": int(len(imd)),
                "supervised_station_days": int(len(sup)),
                "stations_selected": int(imd["location_id"].nunique()),
                "max_rainfall_mm": round(float(imd["target_mm"].max()), 2),
                "mean_rainfall_mm": round(float(imd["target_mm"].mean()), 2),
                "heavy_events_count": int((imd["target_mm"] >= HEAVY_RAIN_THRESHOLD_MM).sum()),
            },
            "daily_series": _df_to_records(daily_series),
            "monthly_totals": _df_to_records(monthly),
            "seasonal_breakdown": _df_to_records(seasonal),
            "extreme_events": _df_to_records(extremes),
            "station_comparison": _df_to_records(station_comp),
            "missing_coverage": _df_to_records(cov.sort_values("usable_days", ascending=False)),
        }

    def run_prediction(self, mode: str, issue_date: Optional[str], station_id: Optional[str], features: Optional[Dict[str, Optional[float]]]) -> Dict[str, Any]:
        if mode == "replay":
            if not issue_date:
                raise ValueError("issue_date is required for replay mode")
            sub = self.supervised_df[self.supervised_df["issue_date"] == issue_date].copy()
            if station_id:
                sub = sub[sub["location_id"] == station_id]
            if sub.empty:
                raise ValueError(f"No historical supervised features found for date={issue_date}")
            X = sub[FEATURES]
            scores = self.model_bundle["classifier"].predict_proba(X)[:, 1]
            preds = np.maximum(0.0, self.model_bundle["regressor"].predict(X))
            th = float(self.model_bundle["threshold"])
            out = sub[["location_id", "Station", "District", "issue_date", "target_date", "target_mm", "heavy_rain"]].copy()
            out["score"] = scores
            out["predicted_mm"] = preds
            out["predicted_heavy"] = (scores >= th).astype(int)
            return {
                "mode": "historical_supervised_inference",
                "threshold": th,
                "predictions": _df_to_records(out),
            }
        elif mode == "custom":
            if not features:
                raise ValueError("features dict is required for custom prediction mode")
            row = {f: features.get(f, np.nan) for f in FEATURES}
            X = pd.DataFrame([row], columns=FEATURES)
            score = float(self.model_bundle["classifier"].predict_proba(X)[:, 1][0])
            pred_mm = float(np.maximum(0.0, self.model_bundle["regressor"].predict(X)[0]))
            th = float(self.model_bundle["threshold"])
            return {
                "mode": "experimental_feature_inference",
                "threshold": th,
                "score": round(score, 6),
                "predicted_mm": round(pred_mm, 3),
                "predicted_heavy": int(score >= th),
                "intensity_category": rainfall_category(pred_mm),
                "note": "Experimental single-vector inference using persisted retrospective research model (uncalibrated).",
            }
        raise ValueError(f"Unsupported prediction mode: {mode}")

    def get_datasets_catalog(self) -> Dict[str, Any]:
        cov_missing_wind = int(self.supervised_df["wind_speed_mean"].isna().sum())
        cov_missing_solar = int(self.supervised_df["solar_mean"].isna().sum())
        datasets = [
            {
                "id": "supervised",
                "name": "Odisha Supervised Weather-to-IMD Panel",
                "file": "data/processed/odisha_supervised.csv",
                "source": "NWDP Telemetry CSVs + IMD 0.25° NetCDF",
                "rows": int(len(self.supervised_df)),
                "columns": int(len(self.supervised_df.columns)),
                "stations": int(self.supervised_df["location_id"].nunique()),
                "period": f"{self.supervised_df['issue_date'].min()} to {self.supervised_df['issue_date'].max()}",
                "missing_summary": f"wind_speed missing: {cov_missing_wind}, solar missing: {cov_missing_solar}; temp/humidity/target: 0",
                "qc_notes": "Duplicate timestamps collapsed; conflicting station-time rows quarantined; >=18 hourly readings required; 07:00-06:00 IST window for 08:30 IST issuance.",
            },
            {
                "id": "imd_daily",
                "name": "IMD 0.25° Gridded Daily Rainfall (24 Station Grid Cells)",
                "file": "data/processed/odisha_imd_daily.csv",
                "source": "India Meteorological Department (RF25_ind2025_rfp25.nc)",
                "rows": int(len(self.imd_daily_df)),
                "columns": int(len(self.imd_daily_df.columns)),
                "stations": int(self.imd_daily_df["location_id"].nunique()),
                "period": f"{self.imd_daily_df['target_date'].min()} to {self.imd_daily_df['target_date'].max()}",
                "missing_summary": f"NaN targets: {int(self.imd_daily_df['target_mm'].isna().sum())}",
                "qc_notes": "Nearest 0.25° grid node matched to each NWDP station coordinate; assumed 24h accumulation ending 08:30 IST.",
            },
            {
                "id": "test_predictions",
                "name": "Chronological Holdout Test Predictions (Sep–Dec 2025)",
                "file": "models/test_predictions.csv",
                "source": "Persisted XGBoost Classifier + Ridge Regressor Evaluation",
                "rows": int(len(self.test_predictions_df)),
                "columns": int(len(self.test_predictions_df.columns)),
                "stations": int(self.test_predictions_df["location_id"].nunique()),
                "period": f"{self.test_predictions_df['issue_date'].min()} to {self.test_predictions_df['issue_date'].max()}",
                "missing_summary": "0 missing predictions",
                "qc_notes": "Strictly isolated chronological test partition; 16 boundary-crossing rows purged prior to split.",
            },
            {
                "id": "stations",
                "name": "Odisha NWDP Monitoring Stations & Grid Mapping",
                "file": "data/processed/odisha_stations.csv",
                "source": "National Water Data Portal (NWDP)",
                "rows": int(len(self.stations_df)),
                "columns": int(len(self.stations_df.columns)),
                "stations": int(len(self.stations_df)),
                "period": "Static station registry",
                "missing_summary": "0 missing coordinates",
                "qc_notes": "24 authentic Odisha monitoring sites across 16 districts.",
            },
        ]
        if self.river_discharge:
            datasets.append(
                {
                    "id": "river_discharge",
                    "name": "Odisha Manual Daily River Discharge (Hydrological Summary)",
                    "file": "data/processed/odisha_river_discharge.json",
                    "source": "National Water Data Portal (NWDP)",
                    "rows": self.river_discharge["valid_records"],
                    "columns": 9,
                    "stations": self.river_discharge["station_count"],
                    "period": f"{self.river_discharge['start_date']} to {self.river_discharge['end_date']}",
                    "missing_summary": "Negative/invalid discharge excluded",
                    "qc_notes": "Aggregated from 265,513 raw observations across 42 stations and 5 river basins.",
                }
            )
        if self.groundwater:
            datasets.append(
                {
                    "id": "groundwater",
                    "name": "Odisha 6-Hourly Groundwater Telemetry (Hydrological Summary)",
                    "file": "data/processed/odisha_groundwater.json",
                    "source": "National Water Data Portal (NWDP)",
                    "rows": self.groundwater["valid_records"],
                    "columns": 9,
                    "stations": self.groundwater["station_count"],
                    "period": f"{self.groundwater['start_date']} to {self.groundwater['end_date']}",
                    "missing_summary": "Valid coordinates & numeric readings retained",
                    "qc_notes": "Aggregated from 74,854 raw telemetry records with RL_MSL metadata.",
                }
            )
        return {
            "datasets": datasets,
            "provenance": self.provenance,
            "hydrology_provenance": self.hydrology_provenance,
        }


@lru_cache(maxsize=1)
def get_store() -> DataStore:
    return DataStore()
