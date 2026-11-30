# JAL-SANKETH | SIH26071

Evidence-first localized heavy-rainfall forecasting and flood susceptibility research prototype for Telangana. **Not a government warning system. No authentic multi-year model has been trained in this build.**

## Start (Windows PowerShell, Python 3.11 recommended)

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pytest -q
python -m streamlit run app.py
```

Use the extracted project root as the working directory. Linux/macOS: `python3 -m venv .venv; source .venv/bin/activate` then the same Python commands. The UI startup test requires Streamlit and streamlit-folium. Network access is required for live forecasts, basemap tiles and installation. No automatic data download or training occurs when the app opens.

## Modes

- **Supervised rainfall (primary):** genuine next-24h classification and regression from timestamped, source-attested observations. The UI explicitly reports untrained status until the required data are supplied and training runs. The default issuance is 08:30 IST (03:00 UTC). Past issues are historical replays, not current warnings.
- **Live NWP:** per-location Open-Meteo numerical forecast; independent of our ML. Click Fetch independent forecasts. Missing/incomplete responses stay unavailable. The window begins at the next complete UTC hour, not necessarily 08:30 IST; the source and validity window are displayed.
- **Synthetic demo (UI only):** archived synthetic rainfall charts only. No synthetic model, no fake ML prediction, no real warning.

## Genuine training (read docs/data_sources.md first)

Acquire multiple years of actual hourly meteorological observations, including historical publication/availability timestamps, and genuine rainfall measurements. The recommended simplest option is one consistent station archive that supplies both observations and rainfall targets. A gauge-based IMD grid can also be used as labels if input observations refer to the same grid and verified accumulation window. No artificial labels or imputed target rainfall are accepted.

Prepare a source CSV and matching provenance manifest according to `docs/data_sources.md` (not included; the files must come from real data):

```powershell
python -m src.ingestion.prepare_observations --raw data/raw/station_hourly.csv --metadata data/raw/station_hourly.metadata.json --output data/processed/observations.csv
```

When the daily panel contains genuine rainfall measurements, the same daily file can supply labels; the model uses different, chronologically disjoint windows for X and y. Example split dates below are illustrative: select dates based on coverage and event counts, BEFORE evaluating the final holdout.

```powershell
python -m src.train_model --observations data/processed/observations.csv --observation-manifest data/processed/observations.metadata.json --labels data/processed/observations.csv --label-manifest data/processed/observations.metadata.json --val-start 2023-01-01T03:00:00Z --test-start 2024-01-01T03:00:00Z --output models
python -m src.evaluate_model
```

For independent IMD rainfall labels, use `--labels data/processed/imd_labels.csv --label-manifest data/processed/imd_labels.metadata.json` instead after conversion and matching documented grid coordinates. Use a new `--output` directory for subsequent experiments; the dashboard reads `models/` by default. Do not copy or load untrusted joblib models. Model hashes provide integrity only, not proof of trust.

Model training writes `rainfall_bundle.joblib`, `model_metrics.json`, and `test_predictions.csv`. Validation selects classifier (average precision) and threshold (F1), regressor (MAE); test is used only once for evaluation of selected models and dummy baselines. The pipeline does not refit using test data. Probabilities are uncalibrated scores. No operational or spatial generalization claim is made.

## Optional data acquisition

Research-only ERA5 archive (not an eligible operational observation input):

```powershell
python -m src.ingestion.historical_weather --start 2020-01-01 --end 2020-12-31 --locations hyderabad warangal
```

IMD NetCDF converter (obtain official files separately; verify date convention and terms first):

```powershell
python -m src.ingestion.rainfall_loader data/raw/imd/YEAR.nc --output data/processed/imd_labels.csv --date-convention end_date --terms "Verified terms reference" --source-note "Actual download date and evidence for end-date convention"
```

The example `end_date` is not an assertion that every IMD file uses that convention. Verify your file before running. No automatic raw file overwrite.

## GIS and decision support

Rainfall hazard, terrain susceptibility and combined index are separate. The optional terrain CSV and authorized shelter inventory schemas are in `docs/data_sources.md`. No terrain data is invented; an unavailable component stays unavailable. The bundled district outline and 20 city coordinates are inherited, not independently verified. Point markers do not represent inundation boundaries. No flood labels, depth/extent, calibrated flood probability, safe route, SMS or WhatsApp integration are claimed.

## Structure

- `app.py`: seven-section Streamlit command center, adapted from original UI architecture.
- `src/ingestion`: source checks, hourly aggregation, IMD extraction, ERA5 research download, terrain import.
- `src/ml`: chronological features, supervised training, inference.
- `src/forecast_loader.py`: independent NWP retrieval, validation and caching.
- `src/flood_risk.py`, `src/alerts.py`: separated heuristic decision support and prototype advisories.
- `src/ui.py`, `src/map.py`: retained CSS and administrative boundary overlay.
- `evacuation/`: retained Haversine utility plus authorization gate.
- `archive/`, `data/demo/`: inactive original prototype and synthetic data, not valid training sources. Original untrusted serialized model omitted from modified ZIP (remains in original upload). Archived modules and tests are not supported entry points.
- `docs/`: methodology, sources, architecture, testing and known limitations.

## Licensing and competition submission

The uploaded repository contains no LICENSE. This private working copy is for evaluation; it does not establish permission to redistribute upstream code or data. Seek permission from copyright holders and verify data terms and SIH originality rules before any public submission. No new license is asserted over upstream material.
