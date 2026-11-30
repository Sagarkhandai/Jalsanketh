# Architecture

```mermaid
flowchart TD
 A[Actual hourly station observations and publication timestamps] --> B[Provenance validation and 24h aggregation]
 C[Actual observed rainfall / IMD grid] --> D[Future rainfall labels]
 B --> E[Causal calendar lags and issuance-time mask]
 D --> F[Join at next 24h target]
 E --> F
 F --> G[Chronological train validation test]
 G --> H[Classifier and regressor selection on validation]
 H --> I[Frozen local model and holdout metrics]
 B --> J[Issue-time inference]
 I --> J
 K[Separate per-location Open-Meteo NWP] --> L[Forecast hazard]
 J --> M[Supervised forecast output]
 N[Verified terrain summaries] --> O[Susceptibility index]
 L --> P[Heuristic decision-support index]
 O --> P
 L --> Q[Prototype advisory]
 M --> R[Streamlit command center]
 P --> R
 Q --> R
 S[District GeoJSON and authorized shelter inventory] --> R
 T[Synthetic demo chart only] --> R
```

The active Streamlit entrypoint was simplified rather than patching the old monolithic app's many assumptions about synthetic data and always-present model outputs. It retains seven sections, dark styling, Folium boundary overlay, existing Haversine utility and the configured pilot locations. The original app and invalid scientific pipeline are archived, not automatically invoked. The default ML status is untrained, and legacy synthetic metrics are not shown. NWP uses independent location requests, retries, timeouts, 15-minute in-memory cache and exact 24 hourly precipitation endpoints. Weather source model-run issuance time is not supplied by the current endpoint; retrieval is recorded separately. Alerts are prototype rainfall advisories, not flood warnings; duplicate IDs are stable per location/validity window. Terrain and shelter data are gated by source metadata; the operator must verify the source. No automatic alert dispatch.
