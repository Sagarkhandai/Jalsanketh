# SIH 2026 Jury Demonstration Workflow (SIH26071)

1. **Launch the Platform**: Run `.\start.ps1` (or `start.bat`) and open `http://127.0.0.1:8000`.
2. **Command Center (Historical ML Replay — `2025-09-03`)**:
   - Show the 24 authentic Odisha NWDP stations on the dark GIS Leaflet map and highlight `OD012 Kelo_1 (JHARSUGUDA)` where IMD observed `141.61 mm` on `2025-09-04`.
   - Point out the honest scientific disclosure: Ridge predicted `12.51 mm` and XGBoost scored `0.0036` (missing the sole holdout heavy event), demonstrating zero fabricated accuracy.
3. **Odisha GIS Map**:
   - Toggle the **IMD 0.25° Grid** overlay and **Rivers (42)** NWDP river discharge gauge layer (plus **GWL (6)** groundwater layer) to showcase multi-layer geospatial intelligence across Odisha's 5 river basins.
4. **Live NWP Forecast Mode**:
   - Switch the top-bar toggle to **Live NWP Forecast** and open **Rainfall Intelligence** for any station to inspect real-time, location-specific Open-Meteo 48-hour hourly precipitation, temperature, humidity, pressure, and wind curves—strictly separated from the supervised ML panel.
5. **ML Model Analytics**:
   - Walk through the chronological split (2,827 train / 780 val / 1,136 test), confusion matrix, ROC/PR curves, residual distribution, actual-vs-predicted scatter, and genuine XGBoost split importances.
6. **Historical Analytics & Data Explorer**:
   - Filter 2025 IMD + NWDP observations by station/district/date, inspect seasonal patterns and missingness coverage, and preview/export raw processed CSVs with SHA-256 provenance.
7. **Flood Susceptibility & What-If Simulator**:
   - Show independent rainfall hazard alongside authentic 2001–2025 NWDP river discharge & 2023–2025 groundwater climatology (with verified terrain explicitly marked unavailable), then demonstrate the hypothetical **What-If Simulator** sliders and transparent mathematical formulas.
8. **Early Warning Alerts & Emergency Resources**:
   - Acknowledge a prototype advisory in SQLite and verify the official IMD/OSDMA/NDMA emergency resource links without synthetic shelter fabrication.
