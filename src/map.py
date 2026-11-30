"""Odisha Flood Risk & Weather Geospatial Map Component (Folium fallback for Streamlit/tests)."""
import html
import logging
from typing import Dict, Any, List, Optional, Union
import folium
import pandas as pd

from src.odisha.config import ODISHA_CENTER, ODISHA_DEFAULT_ZOOM, is_in_odisha, RISK_TIERS
from utils.config import get_carto_tile_config

logger = logging.getLogger(__name__)

RISK_COLOR_MAP: Dict[str, str] = {
    k: v["color_hex"] for k, v in RISK_TIERS.items()
}


def get_risk_color(risk_level: str) -> str:
    level_clean = str(risk_level).capitalize().strip()
    return RISK_COLOR_MAP.get(level_clean, "#64748B")


def create_flood_risk_map(
    locations_data: Union[pd.DataFrame, List[Dict[str, Any]]],
    center: Optional[List[float]] = None,
    zoom_start: int = ODISHA_DEFAULT_ZOOM,
) -> folium.Map:
    records = locations_data.to_dict("records") if isinstance(locations_data, pd.DataFrame) else list(locations_data)
    valid_records = [
        rec for rec in records
        if rec.get("latitude", rec.get("Latitude")) is not None
        and rec.get("longitude", rec.get("Longitude")) is not None
        and is_in_odisha(
            float(rec.get("latitude", rec.get("Latitude"))),
            float(rec.get("longitude", rec.get("Longitude"))),
        )
    ]

    map_center = center if center is not None else ODISHA_CENTER
    tile_cfg = get_carto_tile_config()
    m = folium.Map(location=map_center, zoom_start=zoom_start, tiles=None, control_scale=True)
    if tile_cfg.get("is_custom_url"):
        folium.TileLayer(
            tiles=tile_cfg["tiles"],
            attr=tile_cfg["attr"],
            subdomains=tile_cfg["subdomains"],
            name=tile_cfg["name"],
            control=False,
        ).add_to(m)
    else:
        folium.TileLayer(tiles="OpenStreetMap", name="OpenStreetMap", control=False).add_to(m)

    for rec in valid_records:
        lat = float(rec.get("latitude", rec.get("Latitude")))
        lon = float(rec.get("longitude", rec.get("Longitude")))
        name = html.escape(str(rec.get("name", rec.get("Station", "Odisha Station"))))
        mm = rec.get("predicted_mm", rec.get("rainfall_mm"))
        risk = str(rec.get("risk_level", "Low" if mm is not None else "Unavailable"))
        color = get_risk_color(risk)
        tooltip = f"{name} | {mm:.1f} mm" if mm is not None and pd.notna(mm) else f"{name} | Unavailable"
        folium.CircleMarker(
            location=[lat, lon],
            radius=7,
            color=color,
            fill=True,
            fill_color=color,
            fill_opacity=0.85,
            tooltip=tooltip,
        ).add_to(m)

    return m
