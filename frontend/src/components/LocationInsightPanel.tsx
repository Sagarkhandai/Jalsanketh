import React, { useState } from 'react';
import {
  Download,
  Droplets,
  Gauge,
  SlidersHorizontal,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  ForecastContextMode,
  HistoricalSourceMode,
  MonitoringLocation,
} from '../types/hydromet';
import {
  classifyRainfallLabel,
  classifyRainfallSeverity,
  getLocationRainfallAtStep,
} from '../utils/hydrometCalculations';

interface LocationInsightPanelProps {
  locations: MonitoringLocation[];
  selectedLocation: MonitoringLocation;
  onSelectLocation: (id: string) => void;
  timeStepIndex: number;
  multiplier: number;
  contextMode: ForecastContextMode;
  historicalSource?: HistoricalSourceMode;
  weatherLoading: boolean;
  weatherError: string | null;
  onOpenSimulator: () => void;
  onExportGeoJson: () => void;
}

export const LocationInsightPanel: React.FC<LocationInsightPanelProps> = ({
  locations,
  selectedLocation,
  onSelectLocation,
  timeStepIndex,
  multiplier,
  contextMode,
  historicalSource = 'ml_replay',
  weatherLoading,
  weatherError,
  onOpenSimulator,
  onExportGeoJson,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const isMlReplay = contextMode === 'historical' && historicalSource === 'ml_replay';
  const rainMm = isMlReplay
    ? selectedLocation.mlPredictedMm ?? null
    : getLocationRainfallAtStep(selectedLocation, timeStepIndex, multiplier);

  const severity = classifyRainfallSeverity(isMlReplay ? (selectedLocation.mlObservedMm ?? rainMm) : rainMm);
  const rainLabel =
    weatherLoading && rainMm === null
      ? 'Loading feed…'
      : classifyRainfallLabel(rainMm);

  const severityTextClass =
    severity === 'Critical'
      ? 'text-[#B85A4A]'
      : severity === 'High'
      ? 'text-[#C88D55]'
      : severity === 'Moderate'
      ? 'text-[#C7B795]'
      : severity === 'Low'
      ? 'text-[#819A73]'
      : 'text-[#A0AA9C]';

  const contextTag = isMlReplay
    ? `Supervised Ridge Replay (${selectedLocation.mlIssueDate || '2025-09-03'})`
    : contextMode === 'historical'
    ? 'ERA5 Reanalysis (24h)'
    : contextMode === 'scenario'
    ? `Scenario (${multiplier.toFixed(2)}×)`
    : 'Open-Meteo Live (24h)';

  const traj = selectedLocation.trajectory;
  const numericVals = traj.map((pt) =>
    pt.rainfall24hMm !== null ? pt.rainfall24hMm * multiplier : 0,
  );
  const maxY = Math.max(10, ...numericVals, 1) * 1.15;
  const chartW = 300;
  const chartH = 78;
  const padL = 28;
  const padR = 8;
  const padT = 8;
  const padB = 12;

  const xFor = (i: number) =>
    padL + (i / Math.max(1, traj.length - 1)) * (chartW - padL - padR);
  const yFor = (v: number) =>
    chartH - padB - (v / maxY) * (chartH - padT - padB);

  const pastPts = traj
    .map((pt, i) => ({ pt, i }))
    .filter(({ pt }) => !pt.isForecast && pt.rainfall24hMm !== null);
  const forecastPts = traj
    .map((pt, i) => ({ pt, i }))
    .filter(({ pt }) => (pt.isForecast || pt.hourOffset === 0) && pt.rainfall24hMm !== null);

  const pastLine = pastPts
    .map(({ pt, i }) => `${xFor(i).toFixed(1)},${yFor((pt.rainfall24hMm || 0) * multiplier).toFixed(1)}`)
    .join(' ');
  const forecastLine = forecastPts
    .map(({ pt, i }) => `${xFor(i).toFixed(1)},${yFor((pt.rainfall24hMm || 0) * multiplier).toFixed(1)}`)
    .join(' ');

  const activeIdx = hoverIdx !== null ? hoverIdx : timeStepIndex;
  const activePt = traj[activeIdx] || traj[4];
  const activeVal =
    activePt?.rainfall24hMm !== null && activePt?.rainfall24hMm !== undefined
      ? Number((activePt.rainfall24hMm * multiplier).toFixed(1))
      : null;

  const ranked = [...locations]
    .filter((l) => l.isFeatured || isMlReplay)
    .sort((a, b) => {
      const va = isMlReplay
        ? a.mlObservedMm ?? a.mlPredictedMm ?? -1
        : getLocationRainfallAtStep(a, timeStepIndex, multiplier) ?? -1;
      const vb = isMlReplay
        ? b.mlObservedMm ?? b.mlPredictedMm ?? -1
        : getLocationRainfallAtStep(b, timeStepIndex, multiplier) ?? -1;
      return vb - va;
    });

  const cond = selectedLocation.conditions;

  return (
    <aside className="w-[360px] shrink-0 h-full surface-matte rounded-xl flex flex-col justify-between overflow-hidden">
      <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
        {/* Focused Location Header */}
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-editorial text-[26px] leading-none text-[#EDECE3] tracking-tight truncate">
              {selectedLocation.name}
            </h2>
            <span className={`text-xs font-semibold shrink-0 ${severityTextClass}`}>
              {severity === 'Unavailable' ? 'Unavailable' : `${severity} Risk`}
            </span>
          </div>
          <p className="text-xs text-[#A0AA9C] mt-1 truncate">
            {selectedLocation.code} · {selectedLocation.district} ·{' '}
            <span className="tech-num">
              {selectedLocation.lat.toFixed(2)}°N, {selectedLocation.lon.toFixed(2)}°E
            </span>
          </p>
        </div>

        {/* Primary Precipitation Readout */}
        <div className="pt-3 border-t border-[#A0AA9C]/12">
          <div className="flex items-center justify-between text-xs text-[#A0AA9C]">
            <span className="truncate">{contextTag}</span>
            <span className="shrink-0">{rainLabel}</span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[30px] font-semibold tracking-tight text-[#EDECE3] tabular-nums leading-none">
              {rainMm !== null ? rainMm.toFixed(1) : 'Unavailable'}
            </span>
            {rainMm !== null && <span className="text-sm text-[#A0AA9C]">mm / 24h</span>}
          </div>

          {isMlReplay ? (
            <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] pt-1.5">
              <div className="rounded-md bg-[#141A14] px-2.5 py-1.5 border border-[#A0AA9C]/10">
                <span className="text-[#A0AA9C] block">IMD Grid Actual</span>
                <span className="tech-num text-[#C7B795] font-medium">
                  {selectedLocation.mlObservedMm != null
                    ? `${selectedLocation.mlObservedMm.toFixed(1)} mm`
                    : 'Unavailable'}
                </span>
              </div>
              <div className="rounded-md bg-[#141A14] px-2.5 py-1.5 border border-[#A0AA9C]/10">
                <span className="text-[#A0AA9C] block">XGB Heavy Score</span>
                <span className="tech-num text-[#EDECE3] font-medium">
                  {selectedLocation.mlHeavyScore != null
                    ? selectedLocation.mlHeavyScore.toFixed(4)
                    : 'Unavailable'}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-[#A0AA9C]/85 mt-1">
              {weatherError
                ? weatherError
                : 'Independent Open-Meteo NWP feed (kept separate from ML replay)'}
            </p>
          )}
        </div>

        {/* Compact Weather Conditions (2x2 Hairline Grid) */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-3 border-t border-[#A0AA9C]/12 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[#A0AA9C]">
              <Thermometer className="w-3.5 h-3.5 text-[#819A73]" />
              Temp
            </span>
            <span className="text-[#EDECE3] font-medium tabular-nums">
              {cond.tempC !== null ? `${cond.tempC.toFixed(1)} °C` : 'Unavailable'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[#A0AA9C]">
              <Droplets className="w-3.5 h-3.5 text-[#819A73]" />
              Humidity
            </span>
            <span className="text-[#EDECE3] font-medium tabular-nums">
              {cond.humidityPct !== null ? `${cond.humidityPct.toFixed(0)}%` : 'Unavailable'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[#A0AA9C]">
              <Gauge className="w-3.5 h-3.5 text-[#819A73]" />
              Pressure
            </span>
            <span className="text-[#EDECE3] font-medium tabular-nums">
              {cond.pressureHpa !== null ? `${cond.pressureHpa.toFixed(1)} hPa` : 'Unavailable'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[#A0AA9C]">
              <Wind className="w-3.5 h-3.5 text-[#819A73]" />
              Wind
            </span>
            <span className="text-[#EDECE3] font-medium tabular-nums">
              {cond.windKmh !== null ? `${cond.windKmh.toFixed(1)} km/h` : 'Unavailable'}
            </span>
          </div>
        </div>

        {/* Refined 24h Rolling Precipitation Trajectory Chart */}
        <div className="pt-3 border-t border-[#A0AA9C]/12">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium text-[#EDECE3]">
              24h Rainfall Trajectory
            </span>
            <span className="text-[11px] text-[#A0AA9C] tabular-nums">
              {activePt?.label}: {activeVal !== null ? `${activeVal.toFixed(1)} mm` : 'Unavailable'}
            </span>
          </div>

          <div className="w-full h-[64px]">
            <svg
              className="w-full h-full overflow-visible"
              viewBox={`0 0 ${chartW} ${chartH}`}
              onMouseLeave={() => setHoverIdx(null)}
            >
              <line stroke="#29382B" strokeWidth="1" x1={padL} x2={chartW - padR} y1="14" y2="14" />
              <line stroke="#29382B" strokeWidth="1" x1={padL} x2={chartW - padR} y1="40" y2="40" />
              <line stroke="#29382B" strokeWidth="1" x1={padL} x2={chartW - padR} y1="66" y2="66" />

              <text fill="#A0AA9C" fontSize="8" x="0" y="17" className="tech-num">
                {Math.round(maxY * 0.85)}
              </text>
              <text fill="#A0AA9C" fontSize="8" x="0" y="43" className="tech-num">
                {Math.round(maxY * 0.45)}
              </text>
              <text fill="#A0AA9C" fontSize="8" x="6" y="69" className="tech-num">
                0
              </text>

              {pastLine && (
                <polyline fill="none" stroke="#C7B795" strokeWidth="1.8" points={pastLine} />
              )}
              {forecastLine && (
                <polyline fill="none" stroke="#819A73" strokeWidth="2" points={forecastLine} />
              )}

              <line
                stroke="#EDECE3"
                strokeOpacity="0.45"
                strokeDasharray="2,2"
                strokeWidth="1"
                x1={xFor(activeIdx)}
                x2={xFor(activeIdx)}
                y1={padT}
                y2={chartH - padB}
              />
              {activeVal !== null && (
                <circle cx={xFor(activeIdx)} cy={yFor(activeVal)} r="3" fill="#BBD0A8" />
              )}

              {traj.map((_, i) => (
                <rect
                  key={i}
                  x={xFor(i) - 12}
                  y={0}
                  width={24}
                  height={chartH}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoverIdx(i)}
                />
              ))}
            </svg>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#A0AA9C] mt-1">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-[#C7B795]" />
              {isMlReplay ? 'Observed IMD' : contextMode === 'historical' ? 'ERA5 Past' : 'Past 24h'}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-[#819A73]" />
              {isMlReplay ? 'Ridge Pred' : contextMode === 'historical' ? 'ERA5 Event' : 'NWP Forecast'}
            </span>
          </div>
        </div>

        {/* Stations by Rainfall Ranking */}
        <div className="pt-3 border-t border-[#A0AA9C]/12">
          <div className="flex items-center justify-between text-xs text-[#A0AA9C] mb-1">
            <span>Stations by Rainfall</span>
            <span>{isMlReplay ? 'Obs / Pred' : '24h Total'}</span>
          </div>
          <div className="divide-y divide-[#A0AA9C]/10">
            {ranked.slice(0, 4).map((loc) => {
              const val = isMlReplay
                ? loc.mlObservedMm ?? loc.mlPredictedMm ?? null
                : getLocationRainfallAtStep(loc, timeStepIndex, multiplier);
              const sev = classifyRainfallSeverity(val);
              const isSelected = loc.id === selectedLocation.id;
              const colClass =
                sev === 'Critical'
                  ? 'text-[#B85A4A]'
                  : sev === 'High'
                  ? 'text-[#C88D55]'
                  : sev === 'Moderate'
                  ? 'text-[#C7B795]'
                  : sev === 'Low'
                  ? 'text-[#819A73]'
                  : 'text-[#A0AA9C]';
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => onSelectLocation(loc.id)}
                  className={`w-full py-1.5 px-2 -mx-2 rounded-lg flex items-center justify-between text-left transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#29382B]/70' : 'hover:bg-[#29382B]/35'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-[#EDECE3] truncate">
                      {loc.name}
                    </div>
                    <div className="text-[10.5px] text-[#A0AA9C] truncate">
                      {loc.district} · {loc.basin}
                    </div>
                  </div>
                  <div className="text-right shrink-0 pl-3">
                    <div className={`text-[12.5px] font-semibold tabular-nums ${colClass}`}>
                      {val !== null ? `${val.toFixed(1)} mm` : 'Unavailable'}
                    </div>
                    <div className="text-[10px] text-[#A0AA9C]">
                      {isMlReplay && loc.mlPredictedMm != null
                        ? `Pred ${loc.mlPredictedMm.toFixed(1)} mm`
                        : sev}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Panel Footer Actions */}
      <div className="p-3.5 border-t border-[#A0AA9C]/12 bg-[#141A14]/60 flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenSimulator}
          className="flex-1 py-2 px-3 rounded-lg bg-[#29382B] hover:bg-[#334636] text-[#EDECE3] text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#BBD0A8]" />
          <span>Simulate Scenario</span>
        </button>
        <button
          type="button"
          onClick={onExportGeoJson}
          aria-label="Download GeoJSON data"
          className="p-2 rounded-lg bg-[#19221A] hover:bg-[#29382B] border border-[#A0AA9C]/15 text-[#A0AA9C] hover:text-[#EDECE3] transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
