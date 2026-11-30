import React, { useState } from 'react';
import {
  Activity,
  BellPlus,
  CheckCircle2,
  History,
  LifeBuoy,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Waves,
} from 'lucide-react';
import { MODEL_PERFORMANCE_METRICS } from '../data/odishaHydrometData';
import {
  HistoricalEvent,
  MonitoringLocation,
  PublicAdvisory,
  ReservoirResource,
  ScenarioParams,
  WorkspaceView,
} from '../types/hydromet';
import {
  classifyRainfallSeverity,
  computeBasinSummary,
  computeEffectiveSoilMoisture,
  getLocationRainfallAtStep,
} from '../utils/hydrometCalculations';

interface AnalyticsViewsProps {
  activeView: WorkspaceView;
  onReturnToOverview: () => void;
  locations: MonitoringLocation[];
  selectedLocationId: string;
  onSelectLocation: (id: string) => void;
  historicalEvents: HistoricalEvent[];
  activeEventId: string;
  onSelectHistoricalEvent: (ev: HistoricalEvent) => void;
  resources: ReservoirResource[];
  scenario: ScenarioParams;
  onChangeScenario: (next: ScenarioParams) => void;
  advisories: PublicAdvisory[];
  onToggleAcknowledge: (id: string) => void;
  onOpenAdvisoryModal: () => void;
  multiplier: number;
  timeStepIndex: number;
}

export const AnalyticsViews: React.FC<AnalyticsViewsProps> = ({
  activeView,
  onReturnToOverview,
  locations,
  selectedLocationId,
  onSelectLocation,
  historicalEvents,
  activeEventId,
  onSelectHistoricalEvent,
  resources,
  scenario,
  onChangeScenario,
  advisories,
  onToggleAcknowledge,
  onOpenAdvisoryModal,
  multiplier,
  timeStepIndex,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [basinFilter, setBasinFilter] = useState('All');

  if (activeView === 'overview' || activeView === 'explore-map') return null;

  const getRain = (loc: MonitoringLocation) =>
    getLocationRainfallAtStep(loc, timeStepIndex, multiplier);

  const filteredLocations = locations.filter((loc) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      loc.name.toLowerCase().includes(q) ||
      loc.district.toLowerCase().includes(q) ||
      loc.basin.toLowerCase().includes(q);
    const matchesBasin =
      basinFilter === 'All' ||
      loc.basin.toLowerCase().includes(basinFilter.toLowerCase());
    return matchesSearch && matchesBasin;
  });

  const severityColor = (sev: string) => {
    if (sev === 'Critical') return 'text-[#B85A4A]';
    if (sev === 'High') return 'text-[#C88D55]';
    if (sev === 'Moderate') return 'text-[#C7B795]';
    if (sev === 'Low') return 'text-[#819A73]';
    return 'text-[#A0AA9C]';
  };

  const scenarioSummary = computeBasinSummary(
    locations,
    timeStepIndex,
    scenario.rainfallMultiplier,
  );

  return (
    <div className="flex-1 overflow-y-auto px-8 py-6 space-y-8">
      {/* 1. SCENARIO SIMULATOR */}
      {activeView === 'scenario-simulator' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-6xl">
          <div className="lg:col-span-2 surface-matte rounded-xl p-6 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-editorial text-2xl text-[#EDECE3]">
                  Hypothetical Scenario Parameters
                </h2>
                <p className="text-xs text-[#A0AA9C] mt-1">
                  Apply hypothetical precipitation scaling or soil moisture assumptions against active station telemetry.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeScenario({
                    rainfallMultiplier: 1.0,
                    soilSaturationOverride: null,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-[#29382B] hover:bg-[#344637] text-[#EDECE3] text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#BBD0A8]" />
                <span>Reset</span>
              </button>
            </div>

            <div className="space-y-5 pt-2">
              <div>
                <div className="flex justify-between text-xs mb-2">
                  <span className="text-[#A0AA9C]">Rainfall Intensity Multiplier</span>
                  <span className="text-[#EDECE3] font-semibold tabular-nums">
                    {scenario.rainfallMultiplier.toFixed(2)}× (
                    {Math.round(scenario.rainfallMultiplier * 100)}%)
                  </span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.8}
                  step={0.05}
                  value={scenario.rainfallMultiplier}
                  onChange={(e) =>
                    onChangeScenario({
                      ...scenario,
                      rainfallMultiplier: Number(e.target.value),
                    })
                  }
                  aria-label="Rainfall Intensity Multiplier"
                  className="w-full accent-[#819A73] cursor-pointer"
                />
                <div className="flex justify-between text-[11px] text-[#A0AA9C]/75 mt-1">
                  <span>0.6× Mild</span>
                  <span>1.0× Unscaled Feed</span>
                  <span>1.8× Extreme Intensification</span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-2">
                  <span className="text-[#A0AA9C]">
                    Topsoil Moisture Assumption (0–7 cm)
                  </span>
                  <span className="text-[#C88D55] font-semibold tabular-nums">
                    {scenario.soilSaturationOverride !== null
                      ? `${scenario.soilSaturationOverride}% (Override)`
                      : 'Using Open-Meteo Feed'}
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={65}
                  step={1}
                  value={scenario.soilSaturationOverride ?? 35}
                  onChange={(e) =>
                    onChangeScenario({
                      ...scenario,
                      soilSaturationOverride: Number(e.target.value),
                    })
                  }
                  aria-label="Topsoil Moisture Assumption"
                  className="w-full accent-[#C88D55] cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="surface-matte rounded-xl p-6 flex flex-col justify-between space-y-6">
            <div>
              <span className="text-xs font-medium text-[#C88D55] flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Hypothetical Projection
              </span>
              <h3 className="font-editorial text-2xl text-[#EDECE3] mt-2">
                Scaled Rainfall Summary
              </h3>
            </div>

            <div className="space-y-4 text-xs border-t border-[#A0AA9C]/12 pt-4">
              <div className="flex justify-between">
                <span className="text-[#A0AA9C]">Projected Peak 24h</span>
                <span className="text-[#EDECE3] font-semibold tabular-nums">
                  {scenarioSummary.peakRainfallMm !== null
                    ? `${scenarioSummary.peakRainfallMm.toFixed(1)} mm (${scenarioSummary.peakLocation?.name})`
                    : 'Unavailable'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A0AA9C]">Projected Basin Mean</span>
                <span className="text-[#EDECE3] font-semibold tabular-nums">
                  {scenarioSummary.basinMeanMm !== null
                    ? `${scenarioSummary.basinMeanMm.toFixed(1)} mm`
                    : 'Unavailable'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A0AA9C]">Stations ≥ 64.5 mm</span>
                <span className="text-[#BBD0A8] font-semibold tabular-nums">
                  {scenarioSummary.reportingCount > 0
                    ? `${scenarioSummary.heavyCount} of ${scenarioSummary.reportingCount}`
                    : 'Unavailable'}
                </span>
              </div>
              <div className="flex justify-between gap-4 pt-2 border-t border-[#A0AA9C]/10">
                <span className="text-[#A0AA9C]">Reservoir &amp; Discharge Routing</span>
                <span className="text-[#A0AA9C] text-right">
                  Unavailable (requires hydrodynamic routing backend)
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onReturnToOverview}
              className="w-full py-2.5 rounded-lg bg-[#BBD0A8] hover:bg-[#cde0bc] text-[#101310] text-xs font-semibold cursor-pointer transition-colors"
            >
              View Scenario on 3D Landscape
            </button>
          </div>
        </div>
      )}

      {/* 2. HISTORICAL ANALYTICS */}
      {activeView === 'historical-analytics' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-6xl">
          {historicalEvents.map((ev) => {
            const isSelected = ev.id === activeEventId;
            return (
              <div
                key={ev.id}
                className={`rounded-xl p-6 flex flex-col justify-between transition-colors ${
                  isSelected
                    ? 'surface-elevated border border-[#C7B795]/40'
                    : 'surface-matte'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <span className="text-xs text-[#C7B795] flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5" />
                        {ev.dateLabel}
                      </span>
                      <h3 className="font-editorial text-2xl text-[#EDECE3] mt-1.5">
                        {ev.title}
                      </h3>
                    </div>
                    <span className="text-xs text-[#A0AA9C] shrink-0">
                      {ev.basinFocus}
                    </span>
                  </div>
                  <p className="text-xs text-[#A0AA9C] mt-3 leading-relaxed">
                    {ev.description}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-[#A0AA9C]/12 flex items-center justify-between gap-4">
                  <div className="text-xs text-[#A0AA9C]">
                    <span>Archive Window: </span>
                    <span className="tech-num text-[#EDECE3]">
                      {ev.startDate} to {ev.endDate}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectHistoricalEvent(ev);
                      onReturnToOverview();
                    }}
                    className="px-3.5 py-2 rounded-lg bg-[#29382B] hover:bg-[#344737] text-[#EDECE3] text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    Load ERA5 Event
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 3. MODEL PERFORMANCE (Honest Unavailable State for Unconnected Evaluation Pipeline) */}
      {activeView === 'model-performance' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-6xl">
          <div className="surface-matte rounded-xl p-6 space-y-5">
            <div>
              <span className="text-xs text-[#819A73] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5" />
                Evaluation Status
              </span>
              <h2 className="font-editorial text-2xl text-[#EDECE3] mt-1.5">
                {MODEL_PERFORMANCE_METRICS.modelName}
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#A0AA9C]/12">
              <div>
                <div className="text-xs text-[#A0AA9C]">Explained Variance (R²)</div>
                <div className="text-base font-semibold text-[#A0AA9C] mt-0.5">
                  Unavailable
                </div>
              </div>
              <div>
                <div className="text-xs text-[#A0AA9C]">Skill Gain vs Baseline</div>
                <div className="text-base font-semibold text-[#A0AA9C] mt-0.5">
                  Unavailable
                </div>
              </div>
              <div>
                <div className="text-xs text-[#A0AA9C]">Moderate Rain RMSE</div>
                <div className="text-base font-semibold text-[#A0AA9C] mt-0.5">
                  Unavailable
                </div>
              </div>
              <div>
                <div className="text-xs text-[#A0AA9C]">Extreme Tail RMSE</div>
                <div className="text-base font-semibold text-[#A0AA9C] mt-0.5">
                  Unavailable
                </div>
              </div>
            </div>

            <p className="text-xs text-[#A0AA9C] leading-relaxed pt-2 border-t border-[#A0AA9C]/12">
              {MODEL_PERFORMANCE_METRICS.unavailableReason}
            </p>
          </div>

          <div className="lg:col-span-2 surface-matte rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div>
              <h3 className="font-editorial text-2xl text-[#EDECE3]">
                Atmospheric &amp; Topographic Predictors
              </h3>
              <p className="text-xs text-[#A0AA9C] mt-1">
                Active meteorological data source: {MODEL_PERFORMANCE_METRICS.liveWeatherSource}
              </p>
            </div>
            <div className="rounded-lg bg-[#141A14] border border-[#A0AA9C]/14 p-5 text-xs text-[#A0AA9C] space-y-2">
              <p className="text-[#EDECE3] font-medium">
                Feature attribution and error diagnostics are unavailable
              </p>
              <p className="leading-relaxed">
                This deployment retrieves live hourly precipitation, temperature, humidity, surface pressure, wind speed, and topsoil moisture from Open-Meteo alongside archived ERA5 reanalysis. Quantile confidence bounds and cross-validated feature importance scores will populate only when connected to a verified ML inference &amp; IMD gauge validation backend.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4. EARLY WARNINGS */}
      {activeView === 'early-warnings' && (
        <div className="max-w-5xl space-y-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#A0AA9C]">
              Live OSDMA / IMD alert feed unavailable · {advisories.length} locally logged{' '}
              {advisories.length === 1 ? 'advisory' : 'advisories'}
            </p>
            <button
              type="button"
              onClick={onOpenAdvisoryModal}
              className="px-4 py-2 rounded-lg bg-[#BBD0A8] hover:bg-[#cde0bc] text-[#101310] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <BellPlus className="w-3.5 h-3.5" />
              <span>Issue Advisory</span>
            </button>
          </div>

          {advisories.length === 0 ? (
            <div className="surface-matte rounded-xl p-8 text-center space-y-2">
              <p className="font-editorial text-xl text-[#EDECE3]">
                No Active Advisories Logged
              </p>
              <p className="text-xs text-[#A0AA9C] max-w-md mx-auto leading-relaxed">
                External OSDMA and Central Water Commission alert feeds are not connected. Use Issue Advisory to record local observatory notices.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {advisories.map((adv) => (
                <div
                  key={adv.id}
                  className="surface-matte rounded-xl p-5 flex items-start justify-between gap-6"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-3 text-xs">
                      <span className={`font-semibold ${severityColor(adv.severity)}`}>
                        {adv.severity}
                      </span>
                      <span className="text-[#A0AA9C]">·</span>
                      <span className="text-[#A0AA9C]">{adv.region}</span>
                      <span className="text-[#A0AA9C]">·</span>
                      <span className="text-[#A0AA9C]">{adv.issuedAt}</span>
                    </div>
                    <h3 className="font-editorial text-xl text-[#EDECE3]">{adv.title}</h3>
                    <p className="text-xs text-[#A0AA9C] leading-relaxed">{adv.summary}</p>
                    <p className="text-[11px] text-[#A0AA9C]/75">Source: {adv.source}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleAcknowledge(adv.id)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      adv.acknowledged
                        ? 'bg-[#29382B] text-[#BBD0A8]'
                        : 'bg-[#141A14] border border-[#A0AA9C]/25 text-[#EDECE3] hover:bg-[#29382B]'
                    }`}
                  >
                    {adv.acknowledged && <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>{adv.acknowledged ? 'Acknowledged' : 'Acknowledge'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. EMERGENCY RESOURCES (Static Structural Specs + Honest Unavailable Telemetry) */}
      {activeView === 'emergency-resources' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-6xl">
          {resources.map((res) => (
            <div key={res.id} className="surface-matte rounded-xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs text-[#819A73] flex items-center gap-1.5">
                    <LifeBuoy className="w-3.5 h-3.5" />
                    {res.basin}
                  </span>
                  <h3 className="font-editorial text-2xl text-[#EDECE3] mt-1">
                    {res.name}
                  </h3>
                </div>
                <span className="text-xs font-medium text-[#A0AA9C]">
                  Telemetry Unavailable
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#A0AA9C]/12 text-xs">
                <div>
                  <span className="text-[#A0AA9C] block">Design Gates</span>
                  <span className="text-[#EDECE3] font-semibold tabular-nums">
                    {res.totalGates} spillway gates
                  </span>
                </div>
                <div>
                  <span className="text-[#A0AA9C] block">Full Reservoir Level</span>
                  <span className="text-[#EDECE3] font-semibold tabular-nums">
                    {res.fullLevelFt !== null ? `${res.fullLevelFt.toFixed(1)} ft` : 'Unavailable'}
                  </span>
                </div>
                <div>
                  <span className="text-[#A0AA9C] block">Live Stage / Outflow</span>
                  <span className="text-[#A0AA9C] font-semibold">Unavailable</span>
                </div>
              </div>

              <p className="text-[11.5px] text-[#A0AA9C] pt-1 leading-relaxed">
                {res.telemetryStatus}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* 6. RAINFALL INTELLIGENCE, FLOOD SUSCEPTIBILITY & DATA EXPLORER TABLE VIEWS */}
      {(activeView === 'rainfall-intelligence' ||
        activeView === 'flood-susceptibility' ||
        activeView === 'data-explorer') && (
        <div className="max-w-6xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="relative flex-1 min-w-[240px] max-w-sm">
              <Search className="w-4 h-4 text-[#A0AA9C] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search district, station, or river basin..."
                className="w-full bg-[#19221A] border border-[#A0AA9C]/20 rounded-lg pl-9 pr-3 py-2 text-xs text-[#EDECE3] placeholder:text-[#A0AA9C]/65 focus:outline-none focus:border-[#819A73]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#141A14] border border-[#A0AA9C]/15 text-xs">
              {['All', 'Mahanadi', 'Brahmani', 'Baitarani', 'Chilika'].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBasinFilter(b)}
                  className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                    basinFilter === b
                      ? 'bg-[#29382B] text-[#EDECE3] font-medium'
                      : 'text-[#A0AA9C] hover:text-[#EDECE3]'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </div>

          <div className="surface-matte rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#A0AA9C]/14 text-[#A0AA9C]">
                  <th className="py-3.5 px-4 font-medium">Location</th>
                  <th className="py-3.5 px-4 font-medium">River Basin</th>
                  <th className="py-3.5 px-4 font-medium">Coordinates</th>
                  <th className="py-3.5 px-4 font-medium text-right">24h Rainfall</th>
                  <th className="py-3.5 px-4 font-medium text-right">
                    {activeView === 'flood-susceptibility' ? (
                      <span className="inline-flex items-center gap-1">
                        <Waves className="w-3.5 h-3.5 text-[#819A73]" />
                        River Gauge
                      </span>
                    ) : (
                      'Soil Moisture'
                    )}
                  </th>
                  <th className="py-3.5 px-4 font-medium text-right">Severity</th>
                  <th className="py-3.5 px-4 font-medium text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#A0AA9C]/10">
                {filteredLocations.map((loc) => {
                  const rain = getRain(loc);
                  const sev = classifyRainfallSeverity(rain);
                  const soil = computeEffectiveSoilMoisture(
                    loc,
                    scenario.soilSaturationOverride,
                  );
                  const isFocused = loc.id === selectedLocationId;
                  return (
                    <tr
                      key={loc.id}
                      className={`transition-colors ${
                        isFocused ? 'bg-[#29382B]/45' : 'hover:bg-[#29382B]/25'
                      }`}
                    >
                      <td className="py-3 px-4 font-medium text-[#EDECE3]">
                        {loc.name}
                      </td>
                      <td className="py-3 px-4 text-[#A0AA9C]">
                        {loc.basin} · {loc.subBasin}
                      </td>
                      <td className="py-3 px-4 tech-num text-[#A0AA9C]">
                        {loc.lat.toFixed(2)}°N, {loc.lon.toFixed(2)}°E
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-[#EDECE3]">
                        {rain !== null ? `${rain.toFixed(1)} mm` : 'Unavailable'}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#A0AA9C]">
                        {activeView === 'flood-susceptibility'
                          ? 'Unavailable'
                          : soil !== null
                          ? `${soil}%`
                          : 'Unavailable'}
                      </td>
                      <td className={`py-3 px-4 text-right font-medium ${severityColor(sev)}`}>
                        {sev}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectLocation(loc.id);
                            onReturnToOverview();
                          }}
                          className="px-2.5 py-1 rounded-md bg-[#29382B] hover:bg-[#344637] text-[#BBD0A8] text-[11px] font-medium cursor-pointer"
                        >
                          Focus Map
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
