import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Compass, Mountain, X } from 'lucide-react';
import { AnalyticsViews } from './components/AnalyticsViews';
import { EditorialHeader } from './components/EditorialHeader';
import { GeoTerrainCanvas } from './components/GeoTerrainCanvas';
import { LocationInsightPanel } from './components/LocationInsightPanel';
import { MinimalSidebar } from './components/MinimalSidebar';
import { OdishaMapLibre } from './components/OdishaMapLibre';
import {
  ALL_LOCATIONS,
  HISTORICAL_EVENTS,
  INITIAL_RESOURCES,
} from './data/odishaHydrometData';
import { api } from './services/api';
import {
  ForecastContextMode,
  HistoricalEvent,
  HistoricalSourceMode,
  LayerVisibility,
  MonitoringLocation,
  ProjectionMode,
  PublicAdvisory,
  ReplayDateEntry,
  ScenarioParams,
  WorkspaceView,
} from './types/hydromet';
import {
  buildGeoJsonExport,
  computeBasinSummary,
  computeEffectiveMultiplier,
} from './utils/hydrometCalculations';

interface WeatherApiResponse {
  available: boolean;
  source?: string;
  fetchedAt?: string;
  error?: string;
  stations?: Record<
    string,
    {
      tempC: number | null;
      humidityPct: number | null;
      pressureHpa: number | null;
      windKmh: number | null;
      soilMoisturePct: number | null;
      elevationM: number;
      hourlyTrajectoryMm: Array<{
        hourOffset: number;
        label: string;
        rainfall24hMm: number;
        isForecast: boolean;
      }>;
    }
  >;
}

function hydrateOpenMeteo(
  base: MonitoringLocation[],
  apiData: WeatherApiResponse | null,
): MonitoringLocation[] {
  if (!apiData?.available || !apiData.stations) {
    return base;
  }
  return base.map((loc) => {
    const st = apiData.stations?.[loc.id];
    if (!st) return loc;
    return {
      ...loc,
      elevationM: st.elevationM ?? loc.elevationM,
      conditions: {
        tempC: st.tempC,
        humidityPct: st.humidityPct,
        pressureHpa: st.pressureHpa,
        windKmh: st.windKmh,
      },
      soilMoisturePct: st.soilMoisturePct,
      trajectory: st.hourlyTrajectoryMm,
      dataAvailable: true,
    };
  });
}

function hydrateMlReplay(base: MonitoringLocation[], replay: any): MonitoringLocation[] {
  if (!replay?.stations) return base;
  const byId = new Map<string, any>(replay.stations.map((s: any) => [s.location_id, s]));
  return base.map((loc) => {
    const rec = byId.get(loc.id);
    if (!rec) return loc;
    const pred = rec.predicted_mm ?? null;
    const obs = rec.observed_mm ?? null;
    const traj = loc.trajectory.map((pt, idx) => ({
      ...pt,
      rainfall24hMm: idx <= 4 ? (obs ?? pred) : pred,
    }));
    return {
      ...loc,
      conditions: {
        tempC: rec.temperature_c ?? null,
        humidityPct: rec.humidity_pct ?? null,
        pressureHpa: null,
        windKmh: rec.wind_speed_kmh ?? null,
      },
      trajectory: traj,
      dataAvailable: rec.status === 'available',
      mlPredictedMm: pred,
      mlObservedMm: obs,
      mlHeavyScore: rec.heavy_score ?? null,
      mlPredictedHeavy: rec.predicted_heavy ?? null,
      mlIssueDate: rec.issue_date,
      mlTargetDate: rec.target_date,
    };
  });
}

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [exploreMode, setExploreMode] = useState<'gis2d' | '3d'>('gis2d');
  const [overviewMapMode, setOverviewMapMode] = useState<'satellite' | '3d'>('satellite');
  const [selectedLocationId, setSelectedLocationId] = useState<string>('OD012');
  const [projection, setProjection] = useState<ProjectionMode>('3d');
  const [contextMode, setContextMode] = useState<ForecastContextMode>('live');
  const [historicalSource, setHistoricalSource] = useState<HistoricalSourceMode>('ml_replay');
  const [activeEventId, setActiveEventId] = useState<string>('aug-2023');

  const [replayDates, setReplayDates] = useState<ReplayDateEntry[]>([]);
  const [selectedReplayDate, setSelectedReplayDate] = useState<string>('2025-09-03');

  const [liveLocations, setLiveLocations] = useState<MonitoringLocation[]>(ALL_LOCATIONS);
  const [era5Locations, setEra5Locations] = useState<MonitoringLocation[]>(ALL_LOCATIONS);
  const [replayLocations, setReplayLocations] = useState<MonitoringLocation[]>(ALL_LOCATIONS);

  const [riverStations, setRiverStations] = useState<any[]>([]);
  const [gwlStations, setGwlStations] = useState<any[]>([]);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [layers, setLayers] = useState<LayerVisibility>({
    rivers: true,
    terrainRelief: true,
    rainfallContours: true,
    districts: true,
  });

  const [timeStepIndex, setTimeStepIndex] = useState<number>(4);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const [scenario, setScenario] = useState<ScenarioParams>({
    rainfallMultiplier: 1.25,
    soilSaturationOverride: null,
    handM: 3.5,
    slopeDeg: 4.0,
    imperviousFraction: 0.55,
    includeTerrain: true,
  });

  const [advisories, setAdvisories] = useState<PublicAdvisory[]>([]);

  // Issue Advisory modal
  const [advisoryModalOpen, setAdvisoryModalOpen] = useState(false);
  const [advTitle, setAdvTitle] = useState('Mahanadi Basin Heavy-Rain Watch');
  const [advRegion, setAdvRegion] = useState('Jharsuguda & Sambalpur');
  const [advSeverity, setAdvSeverity] = useState<PublicAdvisory['severity']>('High');
  const [advSummary, setAdvSummary] = useState(
    'Prototype advisory logged for observatory monitoring; verify against official IMD/OSDMA bulletins.',
  );
  const [advError, setAdvError] = useState('');
  const [modelSummary, setModelSummary] = useState<{ mae: number | null; reg: string; cls: string }>({
    mae: null,
    reg: 'Ridge',
    cls: 'XGBoost',
  });

  // Load replay dates, hydrology layers & genuine ML metrics on mount
  useEffect(() => {
    api.getReplayDates().then((res) => {
      setReplayDates(res.dates || []);
      if (res.default_date) setSelectedReplayDate(res.default_date);
    });
    api.getHydrology().then((h) => {
      setRiverStations(h.river_discharge?.stations || []);
      setGwlStations(h.groundwater?.stations || []);
    });
    api.getModelMetrics().then((m) => {
      setModelSummary({
        mae: m?.metrics?.regression?.test?.mae ?? null,
        reg: m?.metrics?.regression?.selected ?? 'Ridge',
        cls: m?.metrics?.classification?.selected ?? 'XGBoost',
      });
    });
  }, []);

  const fetchLive = useCallback((forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setWeatherLoading(true);

    api
      .getLiveWeather(forceRefresh)
      .then((data: WeatherApiResponse) => {
        if (data.available) {
          setLiveLocations(hydrateOpenMeteo(ALL_LOCATIONS, data));
          setWeatherError(null);
        } else {
          setWeatherError(data.error || 'Live Open-Meteo feed unavailable');
        }
      })
      .catch((err) => setWeatherError(err.message || 'Live Open-Meteo feed unavailable'))
      .finally(() => {
        setWeatherLoading(false);
        setRefreshing(false);
      });
  }, []);

  useEffect(() => {
    fetchLive(false);
  }, [fetchLive]);

  // Fetch Historical ML Replay or ERA5 Archive when needed
  const fetchHistorical = useCallback(() => {
    setWeatherLoading(true);
    if (historicalSource === 'ml_replay') {
      api
        .getDashboardSummary('replay', selectedReplayDate, false)
        .then((res) => {
          setReplayLocations(hydrateMlReplay(ALL_LOCATIONS, res));
          setWeatherError(null);
        })
        .catch((err) => setWeatherError(err.message || 'ML Replay unavailable'))
        .finally(() => setWeatherLoading(false));
    } else {
      api
        .getHistoricalEra5(activeEventId)
        .then((data: WeatherApiResponse) => {
          if (data.available) {
            setEra5Locations(hydrateOpenMeteo(ALL_LOCATIONS, data));
            setWeatherError(null);
          } else {
            setWeatherError(data.error || 'ERA5 Archive unavailable');
          }
        })
        .catch((err) => setWeatherError(err.message || 'ERA5 Archive unavailable'))
        .finally(() => setWeatherLoading(false));
    }
  }, [historicalSource, selectedReplayDate, activeEventId]);

  useEffect(() => {
    fetchHistorical();
  }, [fetchHistorical]);

  // Load alerts (SQLite-backed issued + threshold advisories)
  const loadAlerts = useCallback(() => {
    const modeParam = contextMode === 'historical' && historicalSource === 'ml_replay' ? 'replay' : 'live_nwp';
    api
      .getAlerts(modeParam, selectedReplayDate)
      .then((res) => {
        const thresholdList: PublicAdvisory[] = (res.advisories || []).map((a: any) => ({
          id: a.alert_id,
          title: `${a.location} (${a.district})`,
          region: a.district,
          issuedAt: a.issued_at,
          severity: a.severity?.includes('Extremely')
            ? 'Critical'
            : a.severity?.includes('Very')
            ? 'High'
            : 'Moderate',
          summary: a.trigger,
          source: a.mode,
          acknowledged: Boolean(a.acknowledged),
          kind: 'threshold',
        }));
        const issuedList: PublicAdvisory[] = (res.issued_advisories || []).map((a: any) => ({
          id: a.alert_id,
          title: a.title,
          region: a.region,
          issuedAt: a.issued_at,
          severity: a.severity,
          summary: a.summary,
          source: a.source,
          acknowledged: Boolean(a.acknowledged),
          kind: 'issued',
        }));
        setAdvisories([...issuedList, ...thresholdList]);
      })
      .catch(() => {});
  }, [contextMode, historicalSource, selectedReplayDate]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setTimeStepIndex((prev) => (prev < 10 ? prev + 1 : 0));
    }, 1150);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const activeLocations =
    contextMode === 'historical'
      ? historicalSource === 'ml_replay'
        ? replayLocations
        : era5Locations
      : liveLocations;

  const activeEvent = useMemo(
    () => HISTORICAL_EVENTS.find((e) => e.id === activeEventId) || HISTORICAL_EVENTS[0],
    [activeEventId],
  );

  const effectiveMultiplier = useMemo(
    () => computeEffectiveMultiplier(contextMode, scenario),
    [contextMode, scenario],
  );

  const selectedLocation = useMemo(
    () => activeLocations.find((l) => l.id === selectedLocationId) || activeLocations[0],
    [activeLocations, selectedLocationId],
  );

  const isMlReplay = contextMode === 'historical' && historicalSource === 'ml_replay';

  const summary = useMemo(() => {
    if (isMlReplay) {
      let peakLoc: MonitoringLocation | null = null;
      let peakVal = -1;
      let sum = 0;
      let count = 0;
      let heavyCount = 0;
      for (const loc of activeLocations) {
        const val = loc.mlObservedMm ?? loc.mlPredictedMm ?? null;
        if (val == null) continue;
        count++;
        sum += val;
        if (val > peakVal) {
          peakVal = val;
          peakLoc = loc;
        }
        if (val >= 64.5) heavyCount++;
      }
      return {
        peakLocation: peakLoc,
        peakRainfallMm: count > 0 ? Number(peakVal.toFixed(1)) : null,
        basinMeanMm: count > 0 ? Number((sum / count).toFixed(1)) : null,
        reportingCount: count,
        heavyCount,
      };
    }
    return computeBasinSummary(activeLocations, timeStepIndex, effectiveMultiplier);
  }, [activeLocations, timeStepIndex, effectiveMultiplier, isMlReplay]);

  const handleToggleLayer = (layer: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  };

  const handleChangeContextMode = (mode: ForecastContextMode) => {
    setContextMode(mode);
    if (mode === 'historical' && historicalSource === 'ml_replay') {
      setSelectedLocationId('OD012');
    }
  };

  const handleSelectHistoricalEvent = (ev: HistoricalEvent) => {
    setHistoricalSource('era5');
    setActiveEventId(ev.id);
    setContextMode('historical');
    const match = ALL_LOCATIONS.find((l) => l.code === ev.peakLocationCode);
    if (match) setSelectedLocationId(match.id);
    setTimeStepIndex(4);
  };

  const handleToggleAcknowledge = async (id: string) => {
    await api.acknowledgeAlert(id, 'Observatory Operator', 'Reviewed in JAL-SANKETH 2.0');
    loadAlerts();
  };

  const handleSubmitAdvisory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advTitle.trim() || !advRegion.trim() || !advSummary.trim()) {
      setAdvError('Please complete all advisory fields before issuing.');
      return;
    }
    setAdvError('');
    await api.issueAdvisory({
      title: advTitle.trim(),
      region: advRegion.trim(),
      severity: advSeverity,
      summary: advSummary.trim(),
      source: 'Local Observatory Desk (SQLite)',
    });
    setAdvisoryModalOpen(false);
    loadAlerts();
  };

  const handleExportGeoJson = () => {
    const contextLabel = isMlReplay
      ? `Supervised ML Replay (${selectedReplayDate})`
      : contextMode === 'historical'
      ? activeEvent.title
      : contextMode === 'scenario'
      ? `Hypothetical Scenario (${scenario.rainfallMultiplier}x)`
      : 'Open-Meteo Live Weather Forecast';
    const geojson = buildGeoJsonExport(activeLocations, timeStepIndex, effectiveMultiplier, contextLabel);
    const blob = new Blob([JSON.stringify(geojson, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jal-sanketh-${selectedLocation.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.geojson`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const unacknowledgedCount = advisories.filter((a) => !a.acknowledged).length;

  const viewHeaderTitles: Record<WorkspaceView, string> = {
    overview: isMlReplay
      ? 'Odisha Supervised ML Replay'
      : contextMode === 'historical'
      ? activeEvent.basinFocus
      : 'Mahanadi & Coastal Odisha',
    'rainfall-intelligence': 'Rainfall Intelligence',
    'explore-map': 'Explore Odisha GIS & Terrain',
    'historical-analytics': 'Historical Flood Analytics',
    'model-performance': 'Model Performance',
    'flood-susceptibility': 'Flood Susceptibility',
    'early-warnings': 'Early Warnings & Advisories',
    'scenario-simulator': 'Scenario Simulator',
    'emergency-resources': 'Emergency & Reservoir Resources',
    'data-explorer': 'Observational Data Explorer',
  };

  const contextSubtitle = isMlReplay
    ? `Persisted XGBoost + Ridge Holdout Replay · Issue ${selectedReplayDate} 08:30 IST vs IMD 0.25° Grid`
    : contextMode === 'historical'
    ? `ERA5 Reanalysis · ${activeEvent.title} (${activeEvent.dateLabel})`
    : contextMode === 'scenario'
    ? `Hypothetical scenario · ${scenario.rainfallMultiplier.toFixed(2)}× rainfall scaling over live Open-Meteo feed`
    : 'Open-Meteo ECMWF/GFS feed · 24 authentic NWDP Odisha stations';

  const isMapView = activeView === 'overview' || activeView === 'explore-map';

  return (
    <div className="bg-[#101310] text-[#EDECE3] h-screen w-screen overflow-hidden flex">
      <MinimalSidebar
        activeView={activeView}
        onSelectView={setActiveView}
        unacknowledgedCount={unacknowledgedCount}
      />

      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-[#101310]">
        <EditorialHeader
          title={viewHeaderTitles[activeView]}
          contextMode={contextMode}
          onChangeContextMode={handleChangeContextMode}
          contextSubtitle={contextSubtitle}
          onOpenAdvisoryModal={() => setAdvisoryModalOpen(true)}
          onRefresh={() => (contextMode === 'historical' ? fetchHistorical() : fetchLive(true))}
          refreshing={refreshing}
        />

        {/* Historical Mode Sub-Bar: Switch cleanly between Supervised ML Replay & ERA5 Storm Archive */}
        {contextMode === 'historical' && isMapView && (
          <div className="px-6 py-2 border-b border-[#A0AA9C]/12 bg-[#141A14] flex flex-wrap items-center justify-between gap-4 text-xs shrink-0">
            <div className="flex items-center gap-2 overflow-x-auto">
              <div className="p-0.5 rounded-md bg-[#101310] border border-[#A0AA9C]/15 flex items-center gap-0.5 mr-2">
                <button
                  type="button"
                  onClick={() => setHistoricalSource('ml_replay')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                    historicalSource === 'ml_replay' ? 'bg-[#29382B] text-[#BBD0A8]' : 'text-[#A0AA9C]'
                  }`}
                >
                  Supervised ML Replay (2025)
                </button>
                <button
                  type="button"
                  onClick={() => setHistoricalSource('era5')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                    historicalSource === 'era5' ? 'bg-[#29382B] text-[#C7B795]' : 'text-[#A0AA9C]'
                  }`}
                >
                  ERA5 Storm Archive
                </button>
              </div>

              {historicalSource === 'ml_replay' ? (
                <div className="flex items-center gap-2">
                  <span className="text-[#A0AA9C]">Holdout Issue Date (08:30 IST):</span>
                  <select
                    value={selectedReplayDate}
                    onChange={(e) => setSelectedReplayDate(e.target.value)}
                    className="h-7 rounded-md bg-[#19221A] border border-[#A0AA9C]/20 px-2 tech-num text-xs text-[#EDECE3]"
                  >
                    {replayDates.map((d) => (
                      <option key={d.issue_date} value={d.issue_date}>
                        {d.issue_date}{d.heavy_observed > 0 ? ' ★ Heavy Event (141.6 mm)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                HISTORICAL_EVENTS.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => handleSelectHistoricalEvent(ev)}
                    className={`px-3 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      ev.id === activeEventId ? 'bg-[#29382B] text-[#EDECE3] font-medium' : 'text-[#A0AA9C] hover:text-[#EDECE3]'
                    }`}
                  >
                    {ev.title}
                  </button>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={() => setContextMode('live')}
              className="text-[#A0AA9C] hover:text-[#EDECE3] whitespace-nowrap cursor-pointer"
            >
              Return to Live
            </button>
          </div>
        )}

        {isMapView ? (
          <main className="flex-1 flex flex-col min-h-0 p-4 gap-3.5 overflow-hidden">
            {/* Compact Breathable Weather Summary Strip (Overview) */}
            {activeView === 'overview' && (
              <section
                aria-label="Regional weather summary"
                className="grid grid-cols-2 lg:grid-cols-4 gap-6 px-2 py-0.5 shrink-0"
              >
                <div>
                  <span className="text-xs text-[#A0AA9C]">
                    {isMlReplay ? 'Peak Observed (IMD Grid)' : 'Peak 24h Rainfall'}
                  </span>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="text-[22px] font-semibold text-[#EDECE3] tabular-nums">
                      {summary.peakRainfallMm !== null
                        ? `${summary.peakRainfallMm.toFixed(1)} mm`
                        : 'Unavailable'}
                    </span>
                    {summary.peakLocation && (
                      <span className="text-xs text-[#C7B795] truncate">
                        {summary.peakLocation.name}
                      </span>
                    )}
                  </div>
                </div>

                <div className="lg:border-l lg:border-[#A0AA9C]/12 lg:pl-6">
                  <span className="text-xs text-[#A0AA9C]">Regional Basin Mean</span>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="text-[22px] font-semibold text-[#EDECE3] tabular-nums">
                      {summary.basinMeanMm !== null
                        ? `${summary.basinMeanMm.toFixed(1)} mm`
                        : 'Unavailable'}
                    </span>
                    <span className="text-xs text-[#A0AA9C]">
                      {summary.reportingCount > 0
                        ? `across ${summary.reportingCount} stations`
                        : 'feed offline'}
                    </span>
                  </div>
                </div>

                <div className="lg:border-l lg:border-[#A0AA9C]/12 lg:pl-6">
                  <span className="text-xs text-[#A0AA9C]">
                    {isMlReplay ? 'Holdout Model Status' : 'NWDP River Network'}
                  </span>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    {isMlReplay ? (
                      <>
                        <span className="text-[22px] font-semibold text-[#BBD0A8] tabular-nums">
                          {modelSummary.mae != null ? `${modelSummary.mae.toFixed(2)} mm` : 'Loading…'}
                        </span>
                        <span className="text-xs text-[#A0AA9C]">
                          {modelSummary.reg} MAE ({modelSummary.cls} ready)
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-[22px] font-semibold text-[#BBD0A8] tabular-nums">
                          {riverStations.length || 42} Gauges
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveView('flood-susceptibility')}
                          className="text-xs text-[#A0AA9C] hover:text-[#EDECE3] hover:underline cursor-pointer"
                        >
                          5 Odisha basins
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="lg:border-l lg:border-[#A0AA9C]/12 lg:pl-6">
                  <span className="text-xs text-[#A0AA9C]">Active Advisories</span>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="text-[22px] font-semibold text-[#EDECE3] tabular-nums">
                      {advisories.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveView('early-warnings')}
                      className="text-xs text-[#BBD0A8] hover:underline cursor-pointer"
                    >
                      View bulletins
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Explore Map Mode Toggle (MapLibre 2D GIS vs 3D Landscape) */}
            {activeView === 'explore-map' && (
              <div className="flex items-center justify-between px-1 shrink-0">
                <div className="flex items-center gap-2 text-xs text-[#A0AA9C]">
                  <span>Odisha Geospatial Layer Explorer</span>
                  <span>·</span>
                  <span>24 NWDP Sites, IMD 0.25° Grid, 42 River Gauges, 6 GWL Sites</span>
                </div>
                <div className="p-0.5 rounded-lg bg-[#141A14] border border-[#A0AA9C]/15 flex items-center gap-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setExploreMode('gis2d')}
                    className={`px-3 py-1 rounded-md flex items-center gap-1.5 cursor-pointer ${
                      exploreMode === 'gis2d' ? 'bg-[#29382B] text-[#BBD0A8]' : 'text-[#A0AA9C]'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" /> MapLibre GIS 2D
                  </button>
                  <button
                    type="button"
                    onClick={() => setExploreMode('3d')}
                    className={`px-3 py-1 rounded-md flex items-center gap-1.5 cursor-pointer ${
                      exploreMode === '3d' ? 'bg-[#29382B] text-[#BBD0A8]' : 'text-[#A0AA9C]'
                    }`}
                  >
                    <Mountain className="w-3.5 h-3.5" /> 3D Terrain
                  </button>
                </div>
              </div>
            )}

            {/* Asymmetric Map Canvas + Editorial Insight Panel */}
            <div className="flex-1 flex gap-4 min-h-0 overflow-hidden">
              <div className="flex-1 min-w-0 h-full">
                {(activeView === 'explore-map' && exploreMode === 'gis2d') ||
                (activeView === 'overview' && overviewMapMode === 'satellite') ? (
                  <OdishaMapLibre
                    locations={activeLocations}
                    selectedLocationId={selectedLocationId}
                    onSelectLocation={setSelectedLocationId}
                    contextMode={contextMode}
                    historicalSource={historicalSource}
                    timeStepIndex={timeStepIndex}
                    multiplier={effectiveMultiplier}
                    riverStations={riverStations}
                    gwlStations={gwlStations}
                    onSwitchTo3D={
                      activeView === 'overview' ? () => setOverviewMapMode('3d') : undefined
                    }
                  />
                ) : (
                  <div className="relative h-full w-full">
                    {activeView === 'overview' && (
                      <button
                        type="button"
                        onClick={() => setOverviewMapMode('satellite')}
                        className="absolute top-3.5 right-3.5 z-30 px-2.5 py-1.5 rounded-lg bg-[#141A14]/92 border border-[#A0AA9C]/20 text-xs text-[#BBD0A8] hover:bg-[#29382B] cursor-pointer"
                      >
                        Switch to Satellite Map
                      </button>
                    )}
                    <GeoTerrainCanvas
                      locations={activeLocations}
                      selectedLocationId={selectedLocationId}
                      onSelectLocation={setSelectedLocationId}
                      projection={projection}
                      onChangeProjection={setProjection}
                      layers={layers}
                      onToggleLayer={handleToggleLayer}
                      timeStepIndex={timeStepIndex}
                      onChangeTimeStep={setTimeStepIndex}
                      isPlaying={isPlaying}
                      onTogglePlay={() => setIsPlaying((p) => !p)}
                      multiplier={effectiveMultiplier}
                      contextMode={contextMode}
                    />
                  </div>
                )}
              </div>

              {activeView === 'overview' && (
                <LocationInsightPanel
                  locations={activeLocations}
                  selectedLocation={selectedLocation}
                  onSelectLocation={setSelectedLocationId}
                  timeStepIndex={timeStepIndex}
                  multiplier={effectiveMultiplier}
                  contextMode={contextMode}
                  historicalSource={historicalSource}
                  weatherLoading={weatherLoading}
                  weatherError={weatherError}
                  onOpenSimulator={() => {
                    setContextMode('scenario');
                    setActiveView('scenario-simulator');
                  }}
                  onExportGeoJson={handleExportGeoJson}
                />
              )}
            </div>
          </main>
        ) : (
          <AnalyticsViews
            activeView={activeView}
            onReturnToOverview={() => setActiveView('overview')}
            locations={activeLocations}
            selectedLocationId={selectedLocationId}
            onSelectLocation={setSelectedLocationId}
            historicalEvents={HISTORICAL_EVENTS}
            activeEventId={activeEventId}
            onSelectHistoricalEvent={handleSelectHistoricalEvent}
            resources={INITIAL_RESOURCES}
            scenario={scenario}
            onChangeScenario={(next) => {
              setScenario(next);
              setContextMode('scenario');
            }}
            advisories={advisories}
            onToggleAcknowledge={handleToggleAcknowledge}
            onOpenAdvisoryModal={() => setAdvisoryModalOpen(true)}
            multiplier={effectiveMultiplier}
            timeStepIndex={timeStepIndex}
            contextMode={contextMode}
            historicalSource={historicalSource}
            onNavigateToSimulator={() => setActiveView('scenario-simulator')}
          />
        )}
      </div>

      {/* Issue Advisory Modal (Persisted to SQLite) */}
      {advisoryModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="issue-advisory-title"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md surface-matte rounded-xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#A0AA9C]/14 flex items-center justify-between">
              <h2 id="issue-advisory-title" className="font-editorial text-2xl text-[#EDECE3]">
                Issue Regional Advisory
              </h2>
              <button
                type="button"
                onClick={() => setAdvisoryModalOpen(false)}
                aria-label="Close advisory dialog"
                className="text-[#A0AA9C] hover:text-[#EDECE3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitAdvisory} className="p-6 space-y-4 text-xs">
              {advError && (
                <p className="text-[#B85A4A] bg-[#B85A4A]/10 px-3 py-2 rounded-lg">{advError}</p>
              )}
              <div>
                <label htmlFor="adv-title" className="block text-[#A0AA9C] mb-1.5 font-medium">
                  Advisory Title
                </label>
                <input
                  id="adv-title"
                  type="text"
                  value={advTitle}
                  onChange={(e) => setAdvTitle(e.target.value)}
                  className="w-full bg-[#141A14] border border-[#A0AA9C]/20 rounded-lg px-3 py-2 text-[#EDECE3] focus:outline-none focus:border-[#819A73]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="adv-region" className="block text-[#A0AA9C] mb-1.5 font-medium">
                    Affected Region
                  </label>
                  <input
                    id="adv-region"
                    type="text"
                    value={advRegion}
                    onChange={(e) => setAdvRegion(e.target.value)}
                    className="w-full bg-[#141A14] border border-[#A0AA9C]/20 rounded-lg px-3 py-2 text-[#EDECE3] focus:outline-none focus:border-[#819A73]"
                  />
                </div>
                <div>
                  <label htmlFor="adv-severity" className="block text-[#A0AA9C] mb-1.5 font-medium">
                    Severity Level
                  </label>
                  <select
                    id="adv-severity"
                    value={advSeverity}
                    onChange={(e) => setAdvSeverity(e.target.value as PublicAdvisory['severity'])}
                    className="w-full bg-[#141A14] border border-[#A0AA9C]/20 rounded-lg px-3 py-2 text-[#EDECE3] focus:outline-none focus:border-[#819A73]"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="adv-summary" className="block text-[#A0AA9C] mb-1.5 font-medium">
                  Advisory Guidance
                </label>
                <textarea
                  id="adv-summary"
                  rows={3}
                  value={advSummary}
                  onChange={(e) => setAdvSummary(e.target.value)}
                  className="w-full bg-[#141A14] border border-[#A0AA9C]/20 rounded-lg px-3 py-2 text-[#EDECE3] focus:outline-none focus:border-[#819A73] resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAdvisoryModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-[#A0AA9C] hover:text-[#EDECE3] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#BBD0A8] hover:bg-[#cde0bc] text-[#101310] font-semibold cursor-pointer"
                >
                  Publish Advisory
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
