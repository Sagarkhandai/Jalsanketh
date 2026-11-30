# Architecture — JAL-SANKETH 2.0 (SIH26071 Odisha)

```mermaid
flowchart TD
    A["NWDP Authentic Historical CSVs (Weather, River Discharge, Groundwater)"] --> B["Quality Control & Feature Aggregation (src/odisha/)"]
    C["IMD 0.25° Gridded Daily Rainfall NetCDF (RF25_ind2025_rfp25.nc)"] --> D["Nearest Grid Cell Target Alignment"]
    B --> E["Authentic Supervised Panel (4,759 rows, 24 stations)"]
    D --> E
    E --> F["Purged Chronological Split (Train / Val / Test)"]
    F --> G["XGBoost Classifier + Ridge Regressor (models/odisha_rainfall.joblib)"]
    G --> H["FastAPI Backend (backend/main.py + SQLite Alerts DB)"]
    E --> H
    I["Open-Meteo Per-Station Live NWP API (src/forecast_loader.py)"] --> H
    J["Hypothetical Risk Engine (src/flood_risk.py)"] --> H
    H --> K["React + TypeScript + Tailwind + Leaflet + Recharts UI (frontend/dist)"]
    G --> L["Offline Self-Contained HTML Replay (OPEN_ODISHA_DASHBOARD.html)"]
```

## Key Architectural Principles
1. **Strict Separation of Operating Modes**: Historical supervised ML replay, independent live Open-Meteo NWP forecasts, and hypothetical scenario simulation are never mixed or substituted for one another.
2. **Zero Temporal Leakage**: Issuance at 08:30 IST strictly uses prior 07:00–06:00 IST station measurements; 16 boundary-crossing windows are purged between splits.
3. **Scientific Honesty**: Verified Odisha terrain rasters (HAND, slope, imperviousness) and authorized shelter inventories are explicitly marked unavailable rather than fabricated.
