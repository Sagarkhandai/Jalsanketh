"""Build compact, authentic Odisha river discharge and groundwater summaries from NWDP CSVs."""
from pathlib import Path
import argparse
import hashlib
import json
import numpy as np
import pandas as pd

from src.odisha.config import DATA_PATHS, ODISHA_BBOX


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def process_river_discharge(path: Path) -> tuple[dict, dict]:
    df = pd.read_csv(path, low_memory=False)
    val_col = "Manual Daily River Water Discharge (m3/sec)"
    raw_rows = len(df)
    df["time"] = pd.to_datetime(df["Data Acquisition Time"], format="%d-%m-%Y %H:%M", errors="coerce")
    df["value"] = pd.to_numeric(df[val_col], errors="coerce")
    df = df.dropna(subset=["Station", "Latitude", "Longitude", "time", "value"])
    df = df[
        df["value"].ge(0)
        & df["Latitude"].between(ODISHA_BBOX["min_lat"], ODISHA_BBOX["max_lat"])
        & df["Longitude"].between(ODISHA_BBOX["min_lon"], ODISHA_BBOX["max_lon"])
    ].copy()
    df["year_month"] = df["time"].dt.strftime("%Y-%m")
    df["month"] = df["time"].dt.month

    stations = []
    for (station, lat, lon), grp in df.groupby(["Station", "Latitude", "Longitude"]):
        first_row = grp.iloc[0]
        monthly = (
            grp.groupby("month")["value"]
            .agg(["mean", "max", "count"])
            .reset_index()
            .sort_values("month")
        )
        recent_2024_2025 = grp[grp["time"].dt.year >= 2024]
        stations.append(
            {
                "station": str(station),
                "district": str(first_row.get("District", "")),
                "river": str(first_row.get("River", "")),
                "basin": str(first_row.get("Basin", "")),
                "tributary": str(first_row.get("Tributary", "")) if pd.notna(first_row.get("Tributary")) else None,
                "latitude": float(lat),
                "longitude": float(lon),
                "records": int(len(grp)),
                "start_date": grp["time"].min().strftime("%Y-%m-%d"),
                "end_date": grp["time"].max().strftime("%Y-%m-%d"),
                "mean_m3s": round(float(grp["value"].mean()), 3),
                "median_m3s": round(float(grp["value"].median()), 3),
                "p90_m3s": round(float(grp["value"].quantile(0.90)), 3),
                "max_m3s": round(float(grp["value"].max()), 3),
                "recent_2024_2025_mean_m3s": (
                    round(float(recent_2024_2025["value"].mean()), 3) if not recent_2024_2025.empty else None
                ),
                "seasonal_profile": [
                    {
                        "month": int(r["month"]),
                        "mean_m3s": round(float(r["mean"]), 3),
                        "max_m3s": round(float(r["max"]), 3),
                        "count": int(r["count"]),
                    }
                    for _, r in monthly.iterrows()
                ],
            }
        )

    basin_summary = []
    for basin, grp in df.groupby("Basin"):
        basin_summary.append(
            {
                "basin": str(basin),
                "stations": int(grp["Station"].nunique()),
                "rivers": sorted([str(x) for x in grp["River"].dropna().unique()]),
                "records": int(len(grp)),
                "mean_m3s": round(float(grp["value"].mean()), 3),
                "max_m3s": round(float(grp["value"].max()), 3),
            }
        )

    payload = {
        "source": "National Water Data Portal (NWDP) — Odisha Manual Daily River Discharge",
        "units": "m3/sec",
        "station_count": len(stations),
        "valid_records": int(len(df)),
        "start_date": df["time"].min().strftime("%Y-%m-%d"),
        "end_date": df["time"].max().strftime("%Y-%m-%d"),
        "basins": sorted(basin_summary, key=lambda x: x["records"], reverse=True),
        "stations": sorted(stations, key=lambda x: x["max_m3s"], reverse=True),
    }
    prov = {
        "file": path.name,
        "sha256": sha256_file(path),
        "raw_rows": int(raw_rows),
        "valid_rows": int(len(df)),
        "stations": len(stations),
        "units": "m3/sec",
        "value_column": val_col,
        "period": f"{payload['start_date']} to {payload['end_date']}",
    }
    return payload, prov


def process_groundwater(path: Path) -> tuple[dict, dict]:
    df = pd.read_csv(path, low_memory=False)
    val_col = "Groundwater Level Telemetry 6 Hourly (meter)"
    raw_rows = len(df)
    df["time"] = pd.to_datetime(df["Data Acquisition Time"], format="%d-%m-%Y %H:%M", errors="coerce")
    df["value"] = pd.to_numeric(df[val_col], errors="coerce")
    df["rl_msl"] = pd.to_numeric(df.get("RL_MSL"), errors="coerce")
    df = df.dropna(subset=["Station", "Latitude", "Longitude", "time", "value"])
    df = df[
        df["Latitude"].between(ODISHA_BBOX["min_lat"], ODISHA_BBOX["max_lat"])
        & df["Longitude"].between(ODISHA_BBOX["min_lon"], ODISHA_BBOX["max_lon"])
    ].copy()
    df["month"] = df["time"].dt.month

    stations = []
    for (station, lat, lon), grp in df.groupby(["Station", "Latitude", "Longitude"]):
        first_row = grp.iloc[0]
        monthly = (
            grp.groupby("month")["value"]
            .agg(["mean", "min", "max", "count"])
            .reset_index()
            .sort_values("month")
        )
        rl_val = grp["rl_msl"].dropna()
        stations.append(
            {
                "station": str(station),
                "district": str(first_row.get("District", "")),
                "basin": str(first_row.get("Basin", "")),
                "latitude": float(lat),
                "longitude": float(lon),
                "rl_msl_m": round(float(rl_val.iloc[0]), 2) if not rl_val.empty else None,
                "records": int(len(grp)),
                "start_date": grp["time"].min().strftime("%Y-%m-%d"),
                "end_date": grp["time"].max().strftime("%Y-%m-%d"),
                "mean_depth_m": round(float(grp["value"].mean()), 3),
                "min_depth_m": round(float(grp["value"].min()), 3),
                "max_depth_m": round(float(grp["value"].max()), 3),
                "seasonal_profile": [
                    {
                        "month": int(r["month"]),
                        "mean_depth_m": round(float(r["mean"]), 3),
                        "min_depth_m": round(float(r["min"]), 3),
                        "max_depth_m": round(float(r["max"]), 3),
                        "count": int(r["count"]),
                    }
                    for _, r in monthly.iterrows()
                ],
            }
        )

    payload = {
        "source": "National Water Data Portal (NWDP) — Odisha 6-Hourly Groundwater Telemetry",
        "units": "meter (depth to water level)",
        "station_count": len(stations),
        "valid_records": int(len(df)),
        "start_date": df["time"].min().strftime("%Y-%m-%d"),
        "end_date": df["time"].max().strftime("%Y-%m-%d"),
        "stations": sorted(stations, key=lambda x: x["station"]),
    }
    prov = {
        "file": path.name,
        "sha256": sha256_file(path),
        "raw_rows": int(raw_rows),
        "valid_rows": int(len(df)),
        "stations": len(stations),
        "units": "meter",
        "value_column": val_col,
        "period": f"{payload['start_date']} to {payload['end_date']}",
    }
    return payload, prov


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw-dir", type=Path, required=True)
    args = parser.parse_args()

    river_path = args.raw_dir / "river_discharge_manual_daily_odisha_od_2001_2025.csv"
    gwl_path = args.raw_dir / "gwl_tel_6_hourly_odisha_od_2021_2025.csv"

    river_payload, river_prov = process_river_discharge(river_path)
    gwl_payload, gwl_prov = process_groundwater(gwl_path)

    DATA_PATHS["river_discharge_json"].write_text(json.dumps(river_payload, indent=2), encoding="utf-8")
    DATA_PATHS["groundwater_json"].write_text(json.dumps(gwl_payload, indent=2), encoding="utf-8")
    DATA_PATHS["hydrology_provenance_json"].write_text(
        json.dumps(
            {
                "river_discharge": river_prov,
                "groundwater": gwl_prov,
                "notes": (
                    "Authentic historical hydrological context aggregated from NWDP Odisha files. "
                    "River discharge and groundwater stations are separate hydrological gauges from the 24 meteorological stations; "
                    "they provide regional basin context and are not combined into unvalidated flood probability predictions."
                ),
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"Processed river discharge: {river_payload['station_count']} stations, {river_payload['valid_records']} rows")
    print(f"Processed groundwater: {gwl_payload['station_count']} stations, {gwl_payload['valid_records']} rows")


if __name__ == "__main__":
    main()
