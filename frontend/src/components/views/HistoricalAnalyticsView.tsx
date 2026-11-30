import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, History } from 'lucide-react';
import { api } from '../../services/api';
import { HistoricalEvent, MonitoringLocation } from '../../types/hydromet';

interface Props {
  locations: MonitoringLocation[];
  historicalEvents: HistoricalEvent[];
  activeEventId: string;
  onSelectHistoricalEvent: (ev: HistoricalEvent) => void;
  onReturnToOverview: () => void;
}

export const HistoricalAnalyticsView: React.FC<Props> = ({
  locations,
  historicalEvents,
  activeEventId,
  onSelectHistoricalEvent,
  onReturnToOverview,
}) => {
  const [stationId, setStationId] = useState('ALL');
  const [district, setDistrict] = useState('ALL');
  const [startDate, setStartDate] = useState('2025-01-01');
  const [endDate, setEndDate] = useState('2025-12-31');
  const [data, setData] = useState<any>(null);

  const districts = useMemo(
    () => ['ALL', ...Array.from(new Set(locations.map((l) => l.district))).sort()],
    [locations],
  );

  useEffect(() => {
    api.getHistorical(stationId, district, startDate, endDate).then(setData);
  }, [stationId, district, startDate, endDate]);

  const exportUrl = `/api/historical/export?station_id=${encodeURIComponent(stationId)}&district=${encodeURIComponent(district)}&start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Filter Controls */}
      <div className="surface-matte rounded-xl p-4 flex flex-wrap items-end justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[#A0AA9C] mb-1">Station</label>
            <select
              value={stationId}
              onChange={(e) => setStationId(e.target.value)}
              className="h-8 rounded-lg bg-[#141A14] border border-[#A0AA9C]/20 px-2.5 text-[#EDECE3]"
            >
              <option value="ALL">All 24 NWDP Stations</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.code} — {l.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[#A0AA9C] mb-1">District</label>
            <select
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              className="h-8 rounded-lg bg-[#141A14] border border-[#A0AA9C]/20 px-2.5 text-[#EDECE3]"
            >
              {districts.map((d) => (
                <option key={d} value={d}>{d === 'ALL' ? 'All Districts' : d}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[#A0AA9C] mb-1">From</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-8 rounded-lg bg-[#141A14] border border-[#A0AA9C]/20 px-2.5 text-[#EDECE3]"
            />
          </div>
          <div>
            <label className="block text-[#A0AA9C] mb-1">To</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-8 rounded-lg bg-[#141A14] border border-[#A0AA9C]/20 px-2.5 text-[#EDECE3]"
            />
          </div>
        </div>

        <a
          href={exportUrl}
          className="h-8 px-3.5 rounded-lg bg-[#29382B] hover:bg-[#344637] text-[#BBD0A8] font-medium inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </a>
      </div>

      {/* 2025 IMD + NWDP Aggregated Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3]">2025 Daily IMD Gridded Rainfall</h3>
          <p className="text-xs text-[#A0AA9C] mb-3">
            {data?.summary?.imd_station_days?.toLocaleString() || '—'} station-days · Peak {data?.summary?.max_rainfall_mm ?? '—'} mm
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.daily_series || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#29382B" />
                <XAxis dataKey="target_date" tick={{ fill: '#A0AA9C', fontSize: 10 }} minTickGap={25} />
                <YAxis tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#141A14', borderColor: '#29382B', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="max_mm" name="Peak (mm)" stroke="#C88D55" fill="#C88D55" fillOpacity={0.18} />
                <Area type="monotone" dataKey="mean_mm" name="Mean (mm)" stroke="#819A73" fill="#819A73" fillOpacity={0.32} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Monthly Rainfall Accumulation</h3>
          <p className="text-xs text-[#A0AA9C] mb-3">Mean station monthly total vs peak single day (mm)</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthly_totals || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#29382B" />
                <XAxis dataKey="month" tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <YAxis tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#141A14', borderColor: '#29382B', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="mean_station_total_mm" name="Monthly Total (mm)" fill="#819A73" radius={[3, 3, 0, 0]} />
                <Bar dataKey="max_daily_mm" name="Peak Day (mm)" fill="#C7B795" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Extreme Events & Missing Coverage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3] mb-3">Extreme Rainfall Events (≥ 35.6 mm)</h3>
          <div className="max-h-60 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#141A14] text-[#A0AA9C] border-b border-[#A0AA9C]/14">
                <tr>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Station</th>
                  <th className="py-2 px-3">District</th>
                  <th className="py-2 px-3 text-right">IMD Grid (mm)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#A0AA9C]/10">
                {(data?.extreme_events || []).slice(0, 20).map((ev: any, idx: number) => (
                  <tr key={idx}>
                    <td className="py-2 px-3 tech-num">{ev.target_date}</td>
                    <td className="py-2 px-3 text-[#EDECE3]">{ev.Station}</td>
                    <td className="py-2 px-3 text-[#A0AA9C]">{ev.District}</td>
                    <td className="py-2 px-3 text-right tech-num text-[#C88D55] font-medium">
                      {Number(ev.target_mm).toFixed(1)} mm
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3] mb-3">NWDP Station Data Coverage (2025)</h3>
          <div className="max-h-60 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#141A14] text-[#A0AA9C] border-b border-[#A0AA9C]/14">
                <tr>
                  <th className="py-2 px-3">Station</th>
                  <th className="py-2 px-3 text-right">Usable Days</th>
                  <th className="py-2 px-3 text-right">Coverage</th>
                  <th className="py-2 px-3 text-right">Missing Wind/Solar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#A0AA9C]/10">
                {(data?.missing_coverage || []).map((c: any) => (
                  <tr key={c.location_id}>
                    <td className="py-2 px-3 text-[#EDECE3]">{c.Station}</td>
                    <td className="py-2 px-3 text-right tech-num">{c.usable_days} / 365</td>
                    <td className="py-2 px-3 text-right tech-num text-[#819A73]">{c.coverage_pct}%</td>
                    <td className="py-2 px-3 text-right tech-num text-[#A0AA9C]">{c.missing_wind} / {c.missing_solar}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Stitch Historical ERA5 Archive Cards */}
      <div>
        <h3 className="font-editorial text-2xl text-[#EDECE3] mb-3">Historical Odisha Storm Archive (ERA5 Reanalysis)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {historicalEvents.map((ev) => {
            const isSelected = ev.id === activeEventId;
            return (
              <div
                key={ev.id}
                className={`rounded-xl p-6 flex flex-col justify-between transition-colors ${
                  isSelected ? 'surface-elevated border border-[#C7B795]/40' : 'surface-matte'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <span className="text-xs text-[#C7B795] flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5" />
                        {ev.dateLabel}
                      </span>
                      <h4 className="font-editorial text-2xl text-[#EDECE3] mt-1.5">{ev.title}</h4>
                    </div>
                    <span className="text-xs text-[#A0AA9C] shrink-0">{ev.basinFocus}</span>
                  </div>
                  <p className="text-xs text-[#A0AA9C] mt-3 leading-relaxed">{ev.description}</p>
                </div>

                <div className="mt-5 pt-4 border-t border-[#A0AA9C]/12 flex items-center justify-between gap-4">
                  <div className="text-xs text-[#A0AA9C]">
                    <span>Archive Window: </span>
                    <span className="tech-num text-[#EDECE3]">{ev.startDate} to {ev.endDate}</span>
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
      </div>
    </div>
  );
};
