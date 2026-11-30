# TEST REPORT — JAL-SANKETH (SIH26071)

## 1. Automated Python & API Test Suite
Command executed:
```powershell
python -m pytest -q
```
Result: **`30 passed`** (0 failed, 0 skipped).

Covered test modules:
- `tests/test_odisha.py`: Authentic 4,759-row dataset invariants, zero temporal leakage (`feature_cutoff_ist < issue_time_ist`), purged split verification, exact `odisha_rainfall.joblib` inference parity with `models/test_predictions.csv`, metric parity with `models/model_metrics.json`, and 24 Odisha station bounds.
- `tests/test_backend_api.py`: FastAPI `TestClient` integration tests across `/api/health`, `/api/stations`, `/api/dashboard/summary` (200 & 404), `/api/models/metrics`, `/api/predict`, `/api/historical`, `/api/hydrology`, `/api/datasets`, `/api/resources`, `/api/simulate`, `/api/alerts`, and `/api/alerts/issue`.
- `tests/test_forecast_risk.py`: Open-Meteo per-station isolation (no forecast cloning), missing forecast handling, unit/range validation, `src/flood_risk.assess` separation & bounds, Odisha map bounds, shelter provenance gate, and IMD rainfall category thresholds.
- `tests/test_supervised.py`: Synthetic software-only unit tests for leakage prevention, availability cutoff, missing-target non-imputation, chronological splits, and provenance gates.
- `tests/test_dashboard.py`: Legacy Streamlit `app.py` startup smoke test.

---

## 2. Frontend TypeScript & Production Build
Command executed:
```powershell
cd frontend
npm run build
```
Result: **`tsc -b && vite build` exited with code 0** (`dist/index.html`, CSS, and JS bundles emitted cleanly; zero TypeScript errors).

---

## 3. Live Server HTTP Verification (`http://127.0.0.1:8000`)
Verified against running `uvicorn backend.main:app --host 127.0.0.1 --port 8000`:
- `GET /` → `200 OK` (serves Stitch React SPA)
- `GET /api/health` → `200 OK` (`region: Odisha`, `supervised_rows: 4759`, `stations_count: 24`)
- `GET /api/stations` → `200 OK` (24 NWDP stations)
- `GET /api/replay/dates` → `200 OK`
- `GET /api/dashboard/summary?mode=replay&date=2025-09-03` → `200 OK` (`17` active stations, `141.61 mm` peak observed)
- `GET /api/dashboard/summary?mode=replay&date=1999-01-01` → `404 Not Found`
- `GET /api/weather/live` → `200 OK` (`available: True`, `24/24` live Open-Meteo stations)
- `GET /api/weather/historical?eventId=aug-2023` → `200 OK` (`available: True`, `24/24` ERA5 stations)
- `GET /api/weather/hourly?station_id=OD012` → `200 OK` (72 hourly records)
- `GET /api/models/metrics` → `200 OK` (26 feature importances/coefficients, ROC/PR curves, residual histogram)
- `GET /api/models/predictions?issue_date=2025-09-03` → `200 OK`
- `GET /api/historical?station_id=OD012` → `200 OK`
- `GET /api/historical/export?station_id=OD012` → `200 OK` (CSV download)
- `GET /api/hydrology` → `200 OK` (42 river gauges, 6 groundwater sites, `terrain_verified: False`)
- `GET /api/datasets` & `GET /api/datasets/preview` & `GET /api/datasets/export` → `200 OK`
- `GET /api/alerts?mode=replay&date=2025-09-03` → `200 OK`
- `GET /api/resources` → `200 OK` (`shelter_inventory_status: unavailable`)

---

## 4. Browser Automation Status
- **Status:** **Cannot verify** via `chrome_devtools` MCP in this environment because Chrome remote debugging (`C:\Users\hp\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`) was not active on the host.
- **Stitch Visual Reference:** Preserved design reference screenshots exist in `stitch-design/.aistudio/artifacts/brain/4f9999e9-b0ec-4c8a-8de3-2aa3ab57f4f4/.tempmediaStorage/`.
