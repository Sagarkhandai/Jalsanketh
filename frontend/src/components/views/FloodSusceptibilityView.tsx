import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info, Waves } from 'lucide-react';
import { api } from '../../services/api';
import { ForecastContextMode, HistoricalSourceMode, MonitoringLocation } from '../../types/hydromet';
import { getLocationRainfallAtStep } from '../../utils/hydrometCalculations';

interface Props {
  locations: MonitoringLocation[];
  contextMode: ForecastContextMode;
  historicalSource: HistoricalSourceMode;
  timeStepIndex: number;
  multiplier: number;
  onOpenSimulator: () => void;
}

export const FloodSusceptibilityView: React.FC<Props> = ({
  locations,
  contextMode,
  historicalSource,
  timeStepIndex,
  multiplier,
  onOpenSimulator,
}) => {
  const [hydro, setHydro] = useState<any>(null);
  const [riverIdx, setRiverIdx] = useState(0);

  useEffect(() => {
    api.getHydrology().then(setHydro);
  }, []);

  const isMlReplay = contextMode === 'historical' && historicalSource === 'ml_replay';
  const rows = locations
    .map((loc) => {
      const mm = isMlReplay
        ? loc.mlPredictedMm ?? null
        : getLocationRainfallAtStep(loc, timeStepIndex, multiplier);
      const hazard = mm != null ? Number((100 * Math.min(1, Math.max(0, mm / 150))).toFixed(1)) : null;
      return { loc, mm, hazard };
    })
    .sort((a, b) => (b.hazard ?? -1) - (a.hazard ?? -1));

  const rivers = hydro?.river_discharge?.stations || [];
  const basins = hydro?.river_discharge?.basins || [];
  const gwl = hydro?.groundwater?.stations || [];
  const activeRiver = rivers[riverIdx];

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Scientific Separation Disclosure */}
      <div className="rounded-xl bg-[#141A14] border border-[#819A73]/30 p-4 flex items-start gap-3 text-xs text-[#A0AA9C]">
        <Info className="w-4 h-4 shrink-0 text-[#819A73] mt-0.5" />
        <div>
          <strong className="text-[#EDECE3]">Scientific Boundary:</strong> Rainfall hazard index, terrain susceptibility, historical river discharge, and hydraulic inundation extent are separate concepts.{' '}
          <strong className="text-[#EDECE3]">Verified Odisha terrain rasters (HAND, slope, impervious fraction) are unavailable</strong> in this repository, so terrain susceptibility and combined decision-support indices are marked <span className="text-[#C7B795]">Unavailable</span>. Historical NWDP river discharge (42 gauges) and groundwater telemetry (6 sites) are shown independently below.
        </div>
      </div>

      {/* Independent Rainfall Hazard Table + River Basins */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 surface-matte rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#A0AA9C]/12 flex items-center justify-between">
            <div>
              <h2 className="font-editorial text-2xl text-[#EDECE3]">Independent Rainfall Hazard</h2>
              <p className="text-xs text-[#A0AA9C]">Normalized to 150 mm benchmark; terrain susceptibility omitted where unverified</p>
            </div>
            <button
              type="button"
              onClick={onOpenSimulator}
              className="px-3 py-1.5 rounded-lg bg-[#29382B] hover:bg-[#344637] text-[#BBD0A8] text-xs font-medium cursor-pointer"
            >
              Hypothetical Terrain →
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#141A14] text-[#A0AA9C] border-b border-[#A0AA9C]/14">
                <tr>
                  <th className="py-2.5 px-4">Station</th>
                  <th className="py-2.5 px-4">Rainfall</th>
                  <th className="py-2.5 px-4">Rain Hazard</th>
                  <th className="py-2.5 px-4">Terrain Susc.</th>
                  <th className="py-2.5 px-4">Inundation Prob.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#A0AA9C]/10">
                {rows.map(({ loc, mm, hazard }) => (
                  <tr key={loc.id} className="hover:bg-[#29382B]/20">
                    <td className="py-2 px-4 text-[#EDECE3] font-medium">{loc.name}</td>
                    <td className="py-2 px-4 tech-num">{mm != null ? `${mm.toFixed(1)} mm` : 'Unavailable'}</td>
                    <td className="py-2 px-4 tech-num text-[#BBD0A8]">{hazard != null ? `${hazard} / 100` : 'Unavailable'}</td>
                    <td className="py-2 px-4 text-[#A0AA9C]">Unavailable</td>
                    <td className="py-2 px-4 text-[#A0AA9C]">Not Modeled</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 surface-matte rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs text-[#819A73]">
            <Waves className="w-4 h-4" />
            <span>NWDP Historical Hydrological Context (2001–2025)</span>
          </div>
          <h3 className="font-editorial text-2xl text-[#EDECE3]">5 Odisha River Basins</h3>
          <div className="space-y-2.5 pt-1">
            {basins.map((b: any) => (
              <div key={b.basin} className="rounded-lg bg-[#141A14] border border-[#A0AA9C]/12 p-3 text-xs">
                <div className="flex justify-between font-medium text-[#EDECE3]">
                  <span>{b.basin}</span>
                  <span className="tech-num text-[#BBD0A8]">{b.stations} gauges</span>
                </div>
                <div className="text-[11px] text-[#A0AA9C] mt-0.5">Rivers: {b.rivers.join(', ')}</div>
                <div className="flex justify-between tech-num text-[11px] mt-1.5">
                  <span className="text-[#819A73]">Mean: {b.mean_m3s} m³/s</span>
                  <span className="text-[#C7B795]">Peak: {b.max_m3s.toLocaleString()} m³/s</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* River Climatology & Groundwater Telemetry */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-matte rounded-xl p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <h3 className="font-editorial text-xl text-[#EDECE3]">River Discharge Seasonal Profile</h3>
              <p className="text-xs text-[#A0AA9C]">
                {activeRiver ? `${activeRiver.station} (${activeRiver.river}) · ${activeRiver.records.toLocaleString()} daily records` : ''}
              </p>
            </div>
            {rivers.length > 0 && (
              <select
                value={riverIdx}
                onChange={(e) => setRiverIdx(Number(e.target.value))}
                className="h-8 max-w-[180px] rounded-lg bg-[#141A14] border border-[#A0AA9C]/20 px-2 text-xs text-[#EDECE3]"
              >
                {rivers.map((rs: any, idx: number) => (
                  <option key={rs.station} value={idx}>{rs.station} ({rs.river})</option>
                ))}
              </select>
            )}
          </div>
          <div className="h-56">
            {activeRiver && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activeRiver.seasonal_profile}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#29382B" />
                  <XAxis dataKey="month" tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                  <Tooltip contentStyle={{ backgroundColor: '#141A14', borderColor: '#29382B', fontSize: 12 }} />
                  <Bar dataKey="mean_m3s" name="Monthly Mean (m³/s)" fill="#819A73" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Groundwater Level Telemetry (NWDP 2023–2025)</h3>
          <p className="text-xs text-[#A0AA9C] mb-3">6-hourly depth to water table (meters below ground level)</p>
          <div className="space-y-2.5 max-h-56 overflow-y-auto">
            {gwl.map((g: any) => (
              <div key={g.station} className="flex items-center justify-between rounded-lg bg-[#141A14] border border-[#A0AA9C]/12 p-3 text-xs">
                <div>
                  <div className="font-medium text-[#EDECE3]">{g.station}</div>
                  <div className="text-[11px] text-[#A0AA9C]">{g.district} · RL MSL {g.rl_msl_m ?? 'N/A'} m</div>
                </div>
                <div className="text-right tech-num">
                  <div className="text-[#BBD0A8]">Mean: {g.mean_depth_m} m</div>
                  <div className="text-[11px] text-[#A0AA9C]">{g.min_depth_m}–{g.max_depth_m} m</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
