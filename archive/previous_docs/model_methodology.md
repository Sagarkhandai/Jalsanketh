# Model methodology

## Forecast framing

Each issuance t is 03:00 UTC. X is computed exclusively from complete observed windows ending at t or earlier AND whose recorded availability is <=t. y is the measured rainfall in (t,t+24h], from the same location and accumulation convention. The binary label is a deterministic classification of the **actual observed future amount** using configurable threshold (default 64.5 mm); no synthetic label rule is used. Regression target is the original mm value. Missing labels are excluded, never interpolated. The optional multiclass ML task is deferred until enough real class labels exist; the UI's descriptive rainfall categories are not a trained classifier.

## Features

- Rain lags 1–7: exact calendar-day matches, lag 1 means immediately completed period at issue t, only if published by t. Missing days never collapse the time axis.
- Three/seven-day sums and wet-day counts require all window values. Rain trend uses difference between last two available aligned periods.
- Temperature, RH, surface pressure, wind speed, circular wind direction components from prior 1–3 periods. Optional soil moisture/elevation/slope where documented. Location latitude/longitude, seasonal sine/cosine, monsoon flag. No target-period observed atmospheric data or forecast variables enter X.
- All-empty columns removed on training partition alone; median imputation, missing indicators and scaler fit only on training. No global imputation or target leakage.

## Selection and metrics

Chronological train/validation/test partitions grouped by issuance timestamps across all locations. Target end must not cross the following partition boundary. Require both classes in each partition. Dummy prior, logistic regression, RF and XGBoost classifiers; dummy median, ridge, RF and XGBoost regressors. Class weights computed only on training. Select classifier using validation average precision, threshold via validation F1 grid, regression via validation MAE. Frozen selected models evaluated on held-out test plus baselines; results and prediction records persisted. No test evaluation used for selection. Accuracy, precision, recall, F1, AP (PR summary), ROC-AUC, Brier, CSI, false alarm ratio, confusion matrix, MAE/RMSE, event counts and dates recorded. Scores are uncalibrated; evaluate Brier rather than assume calibration. Expanding-window and spatial holdout, confidence intervals, calibration and comparative archived-NWP experiments are future work. A single holdout is implemented. Minimum event-count adequacy beyond both classes must be checked before scientific claims. Label publication delays and later revisions may affect simulated training availability; document as-of archival evidence. Model inference accepts only trained locations and matching source/schema, and refuses historical replay before the held-out test period. Replays after test boundary are not automatically operational forecasts.

## Risk methodology

H = 100*clip(R/150,0,1), R predicted rainfall (mm). S = 100*(0.5*clip(1-HAND/10,0,1)+0.25*clip(1-slope/10,0,1)+0.25*impervious_fraction). Decision-support index D = 0.65H + 0.35S. HAND in m, slope in degrees, imperviousness fraction. Coefficients and normalizations are illustrative and uncalibrated, not a scientific flood probability. Missing H or any terrain component prevents D; antecedent rainfall and soil moisture are retained as optional context, not counted again. No absolute elevation clipping or rainfall-probability double counting. No hydraulic model or flood labels. Future work: verify DEM/HAND derivation, calibrated event-specific runoff and inundation observations, hydrodynamic modeling if justified.
