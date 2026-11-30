import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { AnalyticsViews } from './components/AnalyticsViews';
import { EditorialHeader } from './components/EditorialHeader';
import { GeoTerrainCanvas } from './components/GeoTerrainCanvas';
import { LocationInsightPanel } from './components/LocationInsightPanel';
import { MinimalSidebar } from './components/MinimalSidebar';
import {
  ALL_LOCATIONS,
  HISTORICAL_EVENTS,
  INITIAL_ADVISORIES,
  INITIAL_RESOURCES,
} from './data/odishaHydrometData';
import {
  ForecastContextMode,
  HistoricalEvent,
  LayerVisibility,
  MonitoringLocation,
  ProjectionMode,
  PublicAdvisory,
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

function hydrateLocations(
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

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [selectedLocationId, setSelectedLocationId] = useState<string>('sb-09');
  const [projection, setProjection] = useState<ProjectionMode>('3d');
  const [contextMode, setContextMode] = useState<ForecastContextMode>('live');
  const [activeEventId, setActiveEventId] = useState<string>('aug-2023');

  const [liveLocations, setLiveLocations] = useState<MonitoringLocation[]>(ALL_LOCATIONS);
  const [historicalLocations, setHistoricalLocations] =
    useState<MonitoringLocation[]>(ALL_LOCATIONS);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(true);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [layers, setLayers] = useState<LayerVisibility>({
    rivers: true,
    terrainRelief: true,
    rainfallContours: true,
    districts: true,
  });

  const [timeStepIndex, setTimeStepIndex] = useState<number>(4); // 4 = Current
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const [scenario, setScenario] = useState<ScenarioParams>({
    rainfallMultiplier: 1.25,
    soilSaturationOverride: null,
  });

  const [advisories, setAdvisories] = useState<PublicAdvisory[]>(INITIAL_ADVISORIES);

  // Issue Advisory modal
  const [advisoryModalOpen, setAdvisoryModalOpen] = useState(false);
  const [advTitle, setAdvTitle] = useState('Mahanadi Delta Flood Watch');
  const [advRegion, setAdvRegion] = useState('Cuttack & Kendrapara');
  const [advSeverity, setAdvSeverity] = useState<PublicAdvisory['severity']>('High');
  const [advSummary, setAdvSummary] = useState(
    'Precautionary advisory logged for low-lying river embankment monitoring.',
  );
  const [advError, setAdvError] = useState('');

  // Fetch genuine live Open-Meteo telemetry on mount
  useEffect(() => {
    let active = true;
    setWeatherLoading(true);
    fetch('/api/weather/live')
      .then((res) => res.json() as Promise<WeatherApiResponse>)
      .then((data) => {
        if (!active) return;
        if (data.available) {
          setLiveLocations(hydrateLocations(ALL_LOCATIONS, data));
          setWeatherError(null);
        } else {
          setLiveLocations(ALL_LOCATIONS);
          setWeatherError(data.error || 'Live weather feed unavailable');
        }
      })
      .catch(() => {
        if (!active) return;
        setLiveLocations(ALL_LOCATIONS);
        setWeatherError('Live weather feed unavailable');
      })
      .finally(() => {
        if (active) setWeatherLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Fetch genuine ERA5 Reanalysis historical data when switching to Historical mode
  useEffect(() => {
    if (contextMode !== 'historical') return;
    let active = true;
    setWeatherLoading(true);
    fetch(`/api/weather/historical?eventId=${encodeURIComponent(activeEventId)}`)
      .then((res) => res.json() as Promise<WeatherApiResponse>)
      .then((data) => {
        if (!active) return;
        if (data.available) {
          setHistoricalLocations(hydrateLocations(ALL_LOCATIONS, data));
          setWeatherError(null);
        } else {
          setHistoricalLocations(ALL_LOCATIONS);
          setWeatherError(data.error || 'Historical ERA5 archive unavailable');
        }
      })
      .catch(() => {
        if (!active) return;
        setHistoricalLocations(ALL_LOCATIONS);
        setWeatherError('Historical ERA5 archive unavailable');
      })
      .finally(() => {
        if (active) setWeatherLoading(false);
      });
    return () => {
      active = false;
    };
  }, [contextMode, activeEventId]);

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setTimeStepIndex((prev) => (prev < 10 ? prev + 1 : 0));
    }, 1150);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const activeLocations =
    contextMode === 'historical' ? historicalLocations : liveLocations;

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

  const summary = useMemo(
    () => computeBasinSummary(activeLocations, timeStepIndex, effectiveMultiplier),
    [activeLocations, timeStepIndex, effectiveMultiplier],
  );

  const handleToggleLayer = (layer: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  };

  const handleChangeContextMode = (mode: ForecastContextMode) => {
    setContextMode(mode);
    if (mode === 'historical') {
      const match = ALL_LOCATIONS.find((l) => l.code === activeEvent.peakLocationCode);
      if (match) setSelectedLocationId(match.id);
    }
  };

  const handleSelectHistoricalEvent = (ev: HistoricalEvent) => {
    setActiveEventId(ev.id);
    setContextMode('historical');
    const match = ALL_LOCATIONS.find((l) => l.code === ev.peakLocationCode);
    if (match) setSelectedLocationId(match.id);
    setTimeStepIndex(4);
  };

  const handleToggleAcknowledge = (id: string) => {
    setAdvisories((prev) =>
      prev.map((a) => (a.id === id ? { ...a, acknowledged: !a.acknowledged } : a)),
    );
  };

  const handleSubmitAdvisory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!advTitle.trim() || !advRegion.trim() || !advSummary.trim()) {
      setAdvError('Please complete all advisory fields before issuing.');
      return;
    }
    setAdvError('');
    const nextNum = String(advisories.length + 1).padStart(2, '0');
    const now = new Date();
    const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes(),
    ).padStart(2, '0')} IST`;
    const newAdv: PublicAdvisory = {
      id: `ADV-${nextNum}`,
      title: advTitle.trim(),
      region: advRegion.trim(),
      issuedAt: timeLabel,
      severity: advSeverity,
      summary: advSummary.trim(),
      source: 'Local Observatory Desk',
      acknowledged: false,
    };
    setAdvisories((prev) => [newAdv, ...prev]);
    setAdvisoryModalOpen(false);
  };

  const handleExportGeoJson = () => {
    const contextLabel =
      contextMode === 'historical'
        ? activeEvent.title
        : contextMode === 'scenario'
        ? `Hypothetical Scenario (${scenario.rainfallMultiplier}x)`
        : 'Open-Meteo Live Weather Forecast';
    const geojson = buildGeoJsonExport(
      activeLocations,
      timeStepIndex,
      effectiveMultiplier,
      contextLabel,
    );
    const blob = new Blob([JSON.stringify(geojson, null, 2)], {
      type: 'application/geo+json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jal-sanketh-${selectedLocation.name.toLowerCase()}.geojson`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const unacknowledgedCount = advisories.filter((a) => !a.acknowledged).length;

  const viewHeaderTitles: Record<WorkspaceView, string> = {
    overview:
      contextMode === 'historical'
        ? activeEvent.basinFocus
        : 'Mahanadi & Coastal Odisha',
    'rainfall-intelligence': 'Rainfall Intelligence',
    'explore-map': 'Explore Odisha Terrain',
    'historical-analytics': 'Historical Flood Analytics',
    'model-performance': 'Model Performance',
    'flood-susceptibility': 'Flood Susceptibility',
    'early-warnings': 'Early Warnings & Advisories',
    'scenario-simulator': 'Scenario Simulator',
    'emergency-resources': 'Emergency & Reservoir Resources',
    'data-explorer': 'Observational Data Explorer',
  };

  const contextSubtitle =
    contextMode === 'historical'
      ? `ERA5 Reanalysis · ${activeEvent.title} (${activeEvent.dateLabel})`
      : contextMode === 'scenario'
      ? `Hypothetical scenario · ${scenario.rainfallMultiplier.toFixed(2)}× rainfall scaling over live Open-Meteo feed`
      : 'Open-Meteo ECMWF/GFS feed · 24 weather stations across four Odisha river basins';

  const isMapView = activeView === 'overview' || activeView === 'explore-map';

  return (
    <div className="bg-[#101310] text-[#EDECE3] h-screen w-screen overflow-hidden flex">
      {/* Unclipped Minimal Left Sidebar */}
      <MinimalSidebar
        activeView={activeView}
        onSelectView={setActiveView}
        unacknowledgedCount={unacknowledgedCount}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-[#101310]">
        <EditorialHeader
          title={viewHeaderTitles[activeView]}
          contextMode={contextMode}
          onChangeContextMode={handleChangeContextMode}
          contextSubtitle={contextSubtitle}
          onOpenAdvisoryModal={() => setAdvisoryModalOpen(true)}
        />

        {/* Historical Event Quick Switcher Bar */}
        {contextMode === 'historical' && isMapView && (
          <div className="px-6 py-2 border-b border-[#A0AA9C]/12 bg-[#141A14] flex items-center justify-between gap-4 text-xs shrink-0">
            <div className="flex items-center gap-2 overflow-x-auto">
              <span className="text-[#C7B795] font-medium whitespace-nowrap">
                Historical Archive:
              </span>
              {HISTORICAL_EVENTS.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => handleSelectHistoricalEvent(ev)}
                  className={`px-3 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    ev.id === activeEventId
                      ? 'bg-[#29382B] text-[#EDECE3] font-medium'
                      : 'text-[#A0AA9C] hover:text-[#EDECE3]'
                  }`}
                >
                  {ev.title}
                </button>
              ))}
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

        {/* Flagship Asymmetric Map-First Overview */}
        {isMapView ? (
          <main className="flex-1 flex flex-col min-h-0 p-4 gap-3.5 overflow-hidden">
            {/* Compact Breathable Weather Summary Strip (Overview only) */}
            {activeView === 'overview' && (
              <section
                aria-label="Regional weather summary"
                className="grid grid-cols-2 lg:grid-cols-4 gap-6 px-2 py-0.5 shrink-0"
              >
                <div>
                  <span className="text-xs text-[#A0AA9C]">Peak 24h Rainfall</span>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="text-[22px] font-semibold text-[#EDECE3] tabular-nums">
                      {summary.peakRainfallMm !== null
                        ? `${summary.peakRainfallMm.toFixed(1)} mm`
                        : 'Unavailable'}
                    </span>
                    {summary.peakLocation && (
                      <span className="text-xs text-[#C7B795]">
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
                  <span className="text-xs text-[#A0AA9C]">Hirakud Reservoir Stage</span>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="text-[22px] font-semibold text-[#A0AA9C]">
                      Unavailable
                    </span>
                    <span className="text-xs text-[#A0AA9C]/80">CWC feed offline</span>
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

            {/* Asymmetric 3D Terrain Canvas + Editorial Insight Panel */}
            <div className="flex-1 flex gap-4 min-h-0 overflow-hidden">
              <div className="flex-1 min-w-0 h-full">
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

              {activeView === 'overview' && (
                <LocationInsightPanel
                  locations={activeLocations}
                  selectedLocation={selectedLocation}
                  onSelectLocation={setSelectedLocationId}
                  timeStepIndex={timeStepIndex}
                  multiplier={effectiveMultiplier}
                  contextMode={contextMode}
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
          />
        )}
      </div>

      {/* Issue Advisory Modal */}
      {advisoryModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="issue-advisory-title"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md surface-matte rounded-xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#A0AA9C]/14 flex items-center justify-between">
              <h2
                id="issue-advisory-title"
                className="font-editorial text-2xl text-[#EDECE3]"
              >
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
                <p className="text-[#B85A4A] bg-[#B85A4A]/10 px-3 py-2 rounded-lg">
                  {advError}
                </p>
              )}
              <div>
                <label
                  htmlFor="adv-title"
                  className="block text-[#A0AA9C] mb-1.5 font-medium"
                >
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
                  <label
                    htmlFor="adv-region"
                    className="block text-[#A0AA9C] mb-1.5 font-medium"
                  >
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
                  <label
                    htmlFor="adv-severity"
                    className="block text-[#A0AA9C] mb-1.5 font-medium"
                  >
                    Severity Level
                  </label>
                  <select
                    id="adv-severity"
                    value={advSeverity}
                    onChange={(e) =>
                      setAdvSeverity(e.target.value as PublicAdvisory['severity'])
                    }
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
                <label
                  htmlFor="adv-summary"
                  className="block text-[#A0AA9C] mb-1.5 font-medium"
                >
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
