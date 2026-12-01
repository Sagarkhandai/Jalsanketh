# LOCALIZED HEAVY RAINFALL RISK PREDICTION · Odisha Environmental & Flood Intelligence (SIH26071)

Approved **Google Stitch Obsidian Forest** frontend (`React 18 + TypeScript + Vite + Tailwind CSS v4 + Three.js + MapLibre GL JS + Recharts`) integrated directly with a **Python FastAPI** backend serving authentic **NWDP** observations, **IMD 0.25° gridded rainfall targets**, persisted **XGBoost + Ridge** supervised ML models, **ERA5 Reanalysis** archives, and live **Open-Meteo NWP** telemetry across **24 Odisha monitoring stations (`OD001`–`OD024`)**.

---

## Quick Start (Windows)

From `LOCALIZED HEAVY RAINFALL RISK PREDICTION-SIH2026`:

```powershell
.\start.ps1
```

Or double-click `start.bat`, then open **http://127.0.0.1:8000** in Chrome or Edge.

### Development Mode (Hot Reload)
```powershell
# Terminal 1: FastAPI backend
python -m uvicorn backend.main:app --reload --port 8000

# Terminal 2: Vite frontend (proxies /api to :8000)
cd frontend
npm install
npm run dev
```

---

## Verification & Tests
```powershell
python -m pytest -q
```
- **30 passed** across ML chronological split/leakage checks, persisted model parity (`models/odisha_rainfall.joblib` vs `models/test_predictions.csv`), risk-index separation (`src/flood_risk.py`), and FastAPI integration routes (`tests/test_backend_api.py`).
- **Frontend Production Build:** `cd frontend && npm run build` (`tsc -b && vite build`).

---

## Authentic Data & Scientific Limitations
- **Meteorological & Gridded Target Panel (`data/processed/odisha_supervised.csv`):** 4,759 authentic labeled station-days across 24 NWDP Odisha sites (`OD001`–`OD024`) paired with IMD 0.25° gridded rainfall (`RF25_ind2025_rfp25.nc`).
- **Supervised ML (`models/odisha_rainfall.joblib` & `models/model_metrics.json`):**
  - **Classification (≥64.5 mm):** XGBoost selected by validation PR-AUC (`0.0463`); missed the sole heavy-rain event (`141.61 mm` at `OD012 Kelo_1` on `2025-09-04`) in the isolated Sep–Dec 2025 test split (`TN=1135, FP=0, FN=1, TP=0`).
  - **Regression (24h mm):** Ridge selected among learned candidates by validation MAE; test MAE `6.25 mm`, RMSE `9.11 mm` vs constant median baseline MAE `3.08 mm`.
- **Hydrology Context:** 42 NWDP river discharge gauges (`data/processed/odisha_river_discharge.json`, 265,513 daily rows) and 6 groundwater telemetry stations (`data/processed/odisha_groundwater.json`, 74,854 rows).
- **Explicitly Unavailable:** Verified Odisha terrain rasters (HAND/slope/imperviousness), live CWC reservoir stage feeds, and verified Odisha shelter inventories are not bundled and are marked `Unavailable` rather than fabricated.
