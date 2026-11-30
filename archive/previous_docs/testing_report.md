# Build and testing report

Original ZIP was extracted into a separate working directory; original upload was not changed. No supplied binary model was deserialized. No LICENSE was found. Original synthetic model was omitted from the new ZIP; original archive retains it. The build uses actual uploaded source, retaining selected UI/GIS and utility code, and replacing the active pipeline.

## Executed

- `python -m pytest -q`: **18 passed, 1 skipped** (2.96 s on last run). Tests include exact target period, future-feature mutation, recorded availability, missing day/label, chronological split, candidate classifier/regressor fitting, model persistence and inference with isolated test-only fixtures, synthetic source rejection, duplicate rejection, untrained inference gating, independent NWP location calls with injected test responses, API failure behavior, incomplete rainfall windows, units/ranges, risk separation/bounds, alert IDs, intensity thresholds, Folium GeoJSON overlay and shelter authorization gate. Fixtures are artificial software tests; no real model results were generated or shipped.
- `python -m compileall -q app.py src evacuation`: passed.
- Actual historical API probe failed DNS lookup (`NameResolutionError`). No historical data acquired.
- Isolated venv using system packages created; pip installation of Streamlit, streamlit-folium, netCDF4 failed: `No matching distribution found for streamlit<2,>=1.35`. Streamlit AppTest was skipped (missing dependency). Full browser render and live network integration are unverified. The IMD converter was not tested on official NetCDF files. No DEM or official shelter inventory supplied. No real-world model performance, flood depth or extent claims.

## Remaining priorities

1. Obtain authentic multi-year station measurements and documented publication times, plus matched IMD labels if appropriate. Audit source terms and actual timestamps. Do not substitute reanalysis without revisiting forecast-time availability.
2. Run genuine training, then inspect class balance, PR-AUC, recall, false alarms, regression errors and temporal holdout. Implement expanding-window and spatial validation/calibration if enough events exist.
3. Install dashboard dependencies on a networked machine, run AppTest and manual browser/live forecasts; verify API units and timestamps for all locations.
4. Acquire DEM/HAND/slope/imperviousness and independently verified flood observations; validate susceptibility model. No flood labels yet.
5. Verify geographic boundaries, shelter inventory and upstream reuse permission; add operational monitoring, route safety and human review before any real deployment.

The current build is an engineering MVP, not competition-ready scientific validation or an operational warning system.
