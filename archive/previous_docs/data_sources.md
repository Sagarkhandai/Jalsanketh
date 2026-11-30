# Data sources, contracts and provenance

## Current data state

The only long historical weather panels bundled upstream were synthetic. One small historical Open-Meteo snapshot and one old forecast snapshot are archived, not treated as authentic multi-year gauge training data. No genuine station archive or official IMD NetCDF was supplied or downloaded. A direct Open-Meteo archive request failed DNS resolution in the build environment. The production model remains untrained; no measured results have been invented.

## Source choices

| Source | Data | Access and limitations |
|---|---|---|
| [IMD 0.25-degree daily rainfall](https://www.imdpune.gov.in/cmpg/Griddata/Rainfall_25_NetCDF.html) | Gauge-based gridded daily rainfall; official page describes 1901–2024 coverage | Official yearly NetCDF download page; download not tested here. Verify terms, access, file version and day convention; grid is not a point gauge. |
| [IMD station data / API documentation](https://api.imd.gov.in/public/api_reference.html) | Weather and rainfall observations, official feeds | Obtain historical archive from IMD/data supply or a documented institutional source; permissions/availability of multi-year publication timestamps not established. API docs do not guarantee archive access. |
| [Open-Meteo archive](https://open-meteo.com/en/docs/historical-weather-api) | ERA5/ERA5-Land reanalysis, hourly; ERA5 nominal 0.25 degrees | Research downloader provided. Reanalysis is retrospectively produced, not guaranteed available at issue time, not measured gauge labels. Excluded from strict training. Verify free-use terms and limits. |
| [Open-Meteo forecast](https://open-meteo.com/en/docs) | NWP hourly weather, variable model grid | Public endpoint; source grid coordinates recorded. Live request not verified here; no substitution for model. |
| [ERA5 / ERA5-Land CDS](https://cds.climate.copernicus.eu/) | Retrospective gridded atmosphere/land variables | Account, dataset terms and access conditions; investigate real archived model runs or observation publication times separately. |
| [NASA GPM IMERG](https://gpm.nasa.gov/data) | Satellite-based precipitation estimates | Product-dependent latency and resolution; Earthdata registration may be needed; not point gauges. No downloader or validation in this build. |
| [NCMRWF MERA](https://rds.ncmrwf.gov.in/datasets/mera?tab=overview) | Regional reanalysis | Access, exact coverage, terms and historical availability not independently verified. |
| [NASA Earthdata](https://earthdata.nasa.gov/) / [Copernicus Data Space](https://dataspace.copernicus.eu/) | DEM / satellite imagery | Product access/registration and terms vary. HAND, slope and imperviousness must be derived and validated outside this build; no raster hydrology implemented. |

IMD 24-hour rainfall intensity: [official terminology](https://imdgeospatial.imd.gov.in/Rainfall/) and [forecasting SOP](https://mausam.imd.gov.in/imd_latest/contents/pdf/forecasting_sop.pdf). Heavy ≥64.5 mm, very heavy ≥115.6 mm, extremely heavy ≥204.5 mm. These are rainfall categories, not flood severity classes. The project uses 03:00 UTC (08:30 IST) day boundaries; confirm the original file's convention before aligning. Official observed daily rainfall endpoint uses 08:30 IST to 08:30 IST.

## Hourly observations contract

CSV header (only header shown; no fabricated observation rows):

```
location_id,latitude,longitude,time_utc,available_at_utc,rainfall_mm,temperature_c,humidity_pct,surface_pressure_hpa,wind_speed_kmh,wind_direction_deg,soil_moisture_m3m3,elevation_m,slope_deg
```

Last three columns optional. UTC ISO timestamps must include `Z` or offset. `time_utc` labels the end of the preceding-hour rainfall accumulation. `available_at_utc` must be the authentic time at which the values were available, including reporting delay, not merely observation date or dataset download time. Do not invent it. If source documents a verified conservative publication lag, record derivation and evidence. Hourly source must already have consistent units. Surface pressure, not MSL pressure. Missing observations stay blank. Coordinates constant for each ID, within Telangana bounding box. A 24-hour window contains exactly 24 hourly endpoints (first 04:00 UTC previous day, last 03:00 UTC today). Rainfall is summed, wind direction circular mean, other variables averaged; any missing value in a variable yields missing daily value. Availability is maximum hourly publication time. Incomplete windows are dropped, not filled.

## Daily training contract

```
location_id,latitude,longitude,period_end_utc,available_at_utc,rainfall_mm,temperature_c,humidity_pct,surface_pressure_hpa,wind_speed_kmh,wind_direction_deg,soil_moisture_m3m3,elevation_m,slope_deg
```

For labels-only CSV: `location_id,latitude,longitude,period_end_utc,rainfall_mm`. Labels may be same real panel. Coordinate IDs must refer to the same actual measurement or grid location in both files, not arbitrarily assign a gauge to a grid. Duplicate location-day rows rejected. Missing target dropped. Negative rainfall and physically invalid values rejected. Availability timestamps must not precede period end. Core variables must be present for at least one of the prior 3 periods. At least one complete recent day is needed; all other unavailable lags remain missing. No forward/backward filling targets.

## Manifest (template only)

Use a JSON file with these fields. Replace placeholder values with actual evidence before use. SHA-256 can be computed in PowerShell: `(Get-FileHash data/raw/station_hourly.csv -Algorithm SHA256).Hash.ToLower()`.

```json
{
  "source_name": "ACTUAL station archive name",
  "source_url": "ACTUAL source URL or documented archive reference",
  "downloaded_at_utc": "ACTUAL acquisition time ISO 8601",
  "processing": "Actual steps; original variables and transformations",
  "license_or_terms": "Actual permission or terms reference",
  "sha256": "Actual lowercase SHA-256 of CSV",
  "data_kind": "observed_station",
  "synthetic": false,
  "window": "24h ending 03:00 UTC",
  "precipitation_convention": "preceding hour sum",
  "units": {"rainfall_mm":"mm","temperature_c":"degC","humidity_pct":"%","surface_pressure_hpa":"hPa","wind_speed_kmh":"km/h","wind_direction_deg":"degree","soil_moisture_m3m3":"m3/m3","elevation_m":"m","slope_deg":"degree"},
  "coverage": "Actual date range and locations",
  "resolution": "Actual source temporal and spatial resolution",
  "availability_evidence": "Actual documentation or recorded historical publication timestamps"
}
```

`data_kind` may be `observed_station`, `authoritative_observation_grid` or `satellite_precipitation_estimate` (labels only for satellite). The gate verifies schema, units, hash and operator declaration; it cannot independently authenticate the source or publication timestamps. Do not falsely attest fixtures. Training accepts only these explicit real data kinds and refuses demo paths. Reanalysis manifests generated by the archive downloader are deliberately incompatible with primary training.

## Optional terrain

`data/processed/terrain.csv`: `location_id,latitude,longitude,hand_m,slope_deg,impervious_fraction`. Each location must match configured pilot coordinates. Manifest `terrain.metadata.json`: source_name, source_url, downloaded_at_utc, processing, resolution, coverage, license_or_terms, sha256, synthetic=false, units {hand_m:m,slope_deg:degree,impervious_fraction:fraction}. Record actual DEM/flow processing and aggregation footprint. Missing terrain prevents combined scoring; no arbitrary defaults.

## Authorized shelter inventory

`data/processed/verified_shelters.csv`: `name,latitude,longitude,type,capacity,elevation`. Manifest `verified_shelters.metadata.json`: source_name, source_url, reviewed_at_utc, license_or_terms, sha256, authorized_inventory=true. Review must be within 90 days. Confirm access and current operating status; straight-line lookup is not flood-safe routing. No such inventory is included.
