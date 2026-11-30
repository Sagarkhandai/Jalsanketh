import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CloudRain, Droplets, Gauge, Search, Thermometer } from 'lucide-react';
import { api } from '../../services/api';
import { ForecastContextMode, HistoricalSourceMode, MonitoringLocation } from '../../types/hydromet';
import {
  classifyRainfallSeverity,
  computeEffectiveSoilMoisture,
  getLocationRainfallAtStep,
} from '../../utils/hydrometCalculations';

interface Props {
  locations: MonitoringLocation[];
  selectedLocationId: string;
  onSelectLocation: (id: string) => void;
  onFocusMap: () => void;
  contextMode: ForecastContextMode;
  historicalSource: HistoricalSourceMode;
  multiplier: number;
  timeStepIndex: number;
  soilOverride: number | null;
}

export const RainfallIntelligenceView: React.FC<Props> = ({
  locations,
  selectedLocationId,
  onSelectLocation,
  onFocusMap,
  contextMode,
  historicalSource,
  multiplier,
  timeStepIndex,
  soilOverride,
}) => {
  const [hourlyNwp, setHourlyNwp] = useState<any>(null);
  const [stationPreds, setStationPreds] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [basinFilter, setBasinFilter] = useState('All');

  const selected = locations.find((l) => l.id === selectedLocationId) || locations[0];
  const isMlReplay = contextMode === 'historical' && historicalSource === 'ml_replay';
  const latestHoldout = stationPreds.length > 0 ? stationPreds[stationPreds.length - 1] : null;
  const displayMlPred = selected?.mlPredictedMm ?? latestHoldout?.predicted_mm ?? null;
  const displayMlObs = selected?.mlObservedMm ?? latestHoldout?.target_mm ?? null;
  const displayMlScore = selected?.mlHeavyScore ?? latestHoldout?.score ?? null;
  const displayMlDate = selected?.mlIssueDate ?? latestHoldout?.issue_date ?? null;

  useEffect(() => {
    let active = true;
    api
      .getHourlyNwp(selectedLocationId)
      .then((res) => active && setHourlyNwp(res))
      .catch(() => active && setHourlyNwp({ status: 'unavailable', hourly: [] }));

    api.getModelPredictions(undefined, selectedLocationId).then((res) => {
      if (active) setStationPreds(res.predictions || []);
    });
    return () => {
      active = false;
    };
  }, [selectedLocationId]);

  const hourlySeries = (hourlyNwp?.hourly || []).slice(0, 48).map((h: any, idx: number) => ({
    time: String(h.time).slice(5, 16).replace('T', ' '),
    precipitation: h.precipitation,
    cumRain: Number(
      (hourlyNwp?.hourly || [])
        .slice(0, idx + 1)
        .reduce((acc: number, row: any) => acc + (Number(row.precipitation) || 0), 0)
        .toFixed(2),
    ),
  }));

  const filteredLocations = locations.filter((loc) => {
    const q = searchQuery.trim().toLowerCase();
    const okQ =
      !q ||
      loc.name.toLowerCase().includes(q) ||
      loc.district.toLowerCase().includes(q) ||
      loc.basin.toLowerCase().includes(q);
    const okB = basinFilter === 'All' || loc.basin.toLowerCase().includes(basinFilter.toLowerCase());
    return okQ && okB;
  });

  const severityColor = (sev: string) => {
    if (sev === 'Critical') return 'text-[#B85A4A]';
    if (sev === 'High') return 'text-[#C88D55]';
    if (sev === 'Moderate') return 'text-[#C7B795]';
    if (sev === 'Low') return 'text-[#819A73]';
    return 'text-[#A0AA9C]';
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Top Split: Supervised ML Replay vs Independent Open-Meteo NWP */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-matte rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs text-[#C7B795] font-medium">
                Supervised ML Model ({displayMlDate ? `Holdout ${displayMlDate}` : 'Persisted'})
              </span>
              <h2 className="font-editorial text-2xl text-[#EDECE3] mt-0.5">{selected?.name}</h2>
              <p className="text-xs text-[#A0AA9C]">
                {selected?.code} · {selected?.district} · IMD Grid {selected?.gridLat}°N, {selected?.gridLon}°E
              </p>
            </div>
            <select
              value={selectedLocationId}
              onChange={(e) => onSelectLocation(e.target.value)}
              className="h-8 max-w-[205px] rounded-lg bg-[#141A14] border border-[#A0AA9C]/20 px-2.5 text-xs text-[#EDECE3]"
            >
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.code} — {l.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#A0AA9C]/12 text-xs">
            <div className="rounded-lg bg-[#141A14] p-3 border border-[#A0AA9C]/10">
              <span className="text-[#A0AA9C] block">Ridge 24h Estimate</span>
              <span className="tech-num text-lg font-semibold text-[#BBD0A8] mt-1 block">
                {displayMlPred != null ? `${Number(displayMlPred).toFixed(2)} mm` : 'N/A'}
              </span>
            </div>
            <div className="rounded-lg bg-[#141A14] p-3 border border-[#A0AA9C]/10">
              <span className="text-[#A0AA9C] block">IMD Grid Ground Truth</span>
              <span className="tech-num text-lg font-semibold text-[#C7B795] mt-1 block">
                {displayMlObs != null ? `${Number(displayMlObs).toFixed(2)} mm` : 'N/A'}
              </span>
            </div>
            <div className="rounded-lg bg-[#141A14] p-3 border border-[#A0AA9C]/10">
              <span className="text-[#A0AA9C] block">XGBoost Score</span>
              <span className="tech-num text-lg font-semibold text-[#EDECE3] mt-1 block">
                {displayMlScore != null ? Number(displayMlScore).toFixed(4) : 'N/A'}
              </span>
            </div>
          </div>
        </div>

        <div className="surface-matte rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs text-[#819A73] font-medium">Independent Live NWP (Open-Meteo)</span>
              <h3 className="font-editorial text-2xl text-[#EDECE3] mt-0.5">Station Atmospheric Outlook</h3>
              <p className="text-xs text-[#A0AA9C]">
                {hourlyNwp?.status === 'available'
                  ? `Retrieved ${String(hourlyNwp.retrieved_at).slice(0, 19)} UTC · Separate from ML`
                  : 'Offline or unreachable'}
              </p>
            </div>
            <CloudRain className="w-5 h-5 text-[#819A73]" />
          </div>
          <div className="grid grid-cols-4 gap-2.5 pt-3 border-t border-[#A0AA9C]/12 text-xs">
            <div className="rounded-lg bg-[#141A14] p-2.5 border border-[#A0AA9C]/10">
              <span className="text-[#A0AA9C] flex items-center gap-1"><CloudRain className="w-3 h-3 text-[#819A73]" /> 48h Cum</span>
              <span className="tech-num text-base font-semibold text-[#EDECE3] mt-1 block">
                {hourlySeries.length ? `${hourlySeries[hourlySeries.length - 1].cumRain} mm` : 'N/A'}
              </span>
            </div>
            <div className="rounded-lg bg-[#141A14] p-2.5 border border-[#A0AA9C]/10">
              <span className="text-[#A0AA9C] flex items-center gap-1"><Thermometer className="w-3 h-3 text-[#C7B795]" /> Temp</span>
              <span className="tech-num text-base font-semibold text-[#EDECE3] mt-1 block">
                {selected?.conditions.tempC != null ? `${selected.conditions.tempC.toFixed(1)}°C` : 'N/A'}
              </span>
            </div>
            <div className="rounded-lg bg-[#141A14] p-2.5 border border-[#A0AA9C]/10">
              <span className="text-[#A0AA9C] flex items-center gap-1"><Droplets className="w-3 h-3 text-[#819A73]" /> RH</span>
              <span className="tech-num text-base font-semibold text-[#EDECE3] mt-1 block">
                {selected?.conditions.humidityPct != null ? `${selected.conditions.humidityPct.toFixed(0)}%` : 'N/A'}
              </span>
            </div>
            <div className="rounded-lg bg-[#141A14] p-2.5 border border-[#A0AA9C]/10">
              <span className="text-[#A0AA9C] flex items-center gap-1"><Gauge className="w-3 h-3 text-[#A0AA9C]" /> Press</span>
              <span className="tech-num text-base font-semibold text-[#EDECE3] mt-1 block">
                {selected?.conditions.pressureHpa != null ? `${selected.conditions.pressureHpa.toFixed(0)}` : 'N/A'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Hourly NWP Forecast (48h Open-Meteo)</h3>
          <p className="text-xs text-[#A0AA9C] mb-3">Station-specific precipitation rate and cumulative accumulation</p>
          <div className="h-64">
            {hourlySeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={hourlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#29382B" />
                  <XAxis dataKey="time" tick={{ fill: '#A0AA9C', fontSize: 10 }} minTickGap={22} />
                  <YAxis tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                  <Tooltip contentStyle={{ backgroundColor: '#141A14', borderColor: '#29382B', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="cumRain" name="Cumulative (mm)" stroke="#C7B795" fill="#C7B795" fillOpacity={0.16} />
                  <Area type="monotone" dataKey="precipitation" name="Hourly (mm)" stroke="#819A73" fill="#819A73" fillOpacity={0.35} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#A0AA9C]">
                Hourly NWP forecast unavailable offline.
              </div>
            )}
          </div>
        </div>

        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Holdout Test: Actual vs Predicted (Sep–Dec 2025)</h3>
          <p className="text-xs text-[#A0AA9C] mb-3">Persisted Ridge regressor output vs IMD 0.25° grid target</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stationPreds}>
                <CartesianGrid strokeDasharray="3 3" stroke="#29382B" />
                <XAxis dataKey="target_date" tick={{ fill: '#A0AA9C', fontSize: 10 }} minTickGap={20} />
                <YAxis tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#141A14', borderColor: '#29382B', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine y={64.5} stroke="#B85A4A" strokeDasharray="4 4" label={{ value: '64.5 mm Heavy', fill: '#B85A4A', fontSize: 10 }} />
                <Line type="monotone" dataKey="target_mm" name="IMD Grid Actual (mm)" stroke="#C7B795" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="predicted_mm" name="Ridge Predicted (mm)" stroke="#819A73" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Station Table */}
      <div className="space-y-4">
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
            {['All', 'Mahanadi', 'Brahmani', 'Baitarani', 'Rushikulya'].map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBasinFilter(b)}
                className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                  basinFilter === b ? 'bg-[#29382B] text-[#EDECE3] font-medium' : 'text-[#A0AA9C] hover:text-[#EDECE3]'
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
                <th className="py-3 px-4 font-medium">Station</th>
                <th className="py-3 px-4 font-medium">District · Basin</th>
                <th className="py-3 px-4 font-medium">Coordinates</th>
                <th className="py-3 px-4 font-medium text-right">{isMlReplay ? 'Ridge Pred / IMD Obs' : '24h Rainfall'}</th>
                <th className="py-3 px-4 font-medium text-right">Soil Moisture</th>
                <th className="py-3 px-4 font-medium text-right">Severity</th>
                <th className="py-3 px-4 font-medium text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#A0AA9C]/10">
              {filteredLocations.map((loc) => {
                const rain = isMlReplay
                  ? loc.mlPredictedMm ?? null
                  : getLocationRainfallAtStep(loc, timeStepIndex, multiplier);
                const sev = classifyRainfallSeverity(isMlReplay ? (loc.mlObservedMm ?? rain) : rain);
                const soil = computeEffectiveSoilMoisture(loc, soilOverride);
                return (
                  <tr key={loc.id} className={loc.id === selectedLocationId ? 'bg-[#29382B]/45' : 'hover:bg-[#29382B]/25'}>
                    <td className="py-2.5 px-4 font-medium text-[#EDECE3]">
                      <span className="tech-num text-[#819A73] mr-2">{loc.code}</span>
                      {loc.name}
                    </td>
                    <td className="py-2.5 px-4 text-[#A0AA9C]">{loc.district} · {loc.basin}</td>
                    <td className="py-2.5 px-4 tech-num text-[#A0AA9C]">{loc.lat.toFixed(2)}°N, {loc.lon.toFixed(2)}°E</td>
                    <td className="py-2.5 px-4 text-right font-semibold tabular-nums text-[#EDECE3]">
                      {isMlReplay
                        ? `${rain != null ? rain.toFixed(1) : '—'} / ${loc.mlObservedMm != null ? loc.mlObservedMm.toFixed(1) : '—'} mm`
                        : rain !== null
                        ? `${rain.toFixed(1)} mm`
                        : 'Unavailable'}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-[#A0AA9C]">
                      {soil !== null ? `${soil}%` : 'Unavailable'}
                    </td>
                    <td className={`py-2.5 px-4 text-right font-medium ${severityColor(sev)}`}>{sev}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectLocation(loc.id);
                          onFocusMap();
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
    </div>
  );
};
