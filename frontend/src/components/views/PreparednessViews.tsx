import React, { useEffect, useState } from 'react';
import {
  BellPlus,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  LifeBuoy,
  PhoneCall,
} from 'lucide-react';
import { api } from '../../services/api';
import { MonitoringLocation, PublicAdvisory, ReservoirResource } from '../../types/hydromet';

export const EarlyWarningsView: React.FC<{
  advisories: PublicAdvisory[];
  onToggleAcknowledge: (id: string) => void;
  onOpenAdvisoryModal: () => void;
}> = ({ advisories, onToggleAcknowledge, onOpenAdvisoryModal }) => {
  const severityColor = (sev: string) => {
    if (sev === 'Critical' || sev.includes('Extremely')) return 'text-[#B85A4A]';
    if (sev === 'High' || sev.includes('Very')) return 'text-[#C88D55]';
    if (sev === 'Moderate' || sev.includes('Heavy')) return 'text-[#C7B795]';
    return 'text-[#819A73]';
  };

  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#A0AA9C]">
          Prototype advisory console · {advisories.length} active{' '}
          {advisories.length === 1 ? 'advisory' : 'advisories'} (persisted in SQLite; not an official IMD/OSDMA feed)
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
          <p className="font-editorial text-xl text-[#EDECE3]">No Active Advisories Logged</p>
          <p className="text-xs text-[#A0AA9C] max-w-md mx-auto leading-relaxed">
            No stations exceeded the ≥64.5 mm threshold in the current active view. Use Issue Advisory to record local observatory notices.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {advisories.map((adv) => (
            <div key={adv.id} className="surface-matte rounded-xl p-5 flex items-start justify-between gap-6">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className={`font-semibold ${severityColor(adv.severity)}`}>{adv.severity}</span>
                  <span className="text-[#A0AA9C]">·</span>
                  <span className="text-[#A0AA9C]">{adv.region}</span>
                  <span className="text-[#A0AA9C]">·</span>
                  <span className="tech-num text-[#A0AA9C]">{adv.issuedAt}</span>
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
  );
};

export const EmergencyResourcesView: React.FC<{ fallbackResources: ReservoirResource[] }> = ({
  fallbackResources,
}) => {
  const [resData, setResData] = useState<any>(null);

  useEffect(() => {
    api.getResources().then(setResData);
  }, []);

  const reservoirs: ReservoirResource[] = resData?.reservoirs || fallbackResources;

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="surface-matte rounded-xl p-5 flex items-start justify-between gap-4">
        <div>
          <span className="text-xs text-[#C7B795] font-medium">Authorized Shelter Inventory Status</span>
          <h2 className="font-editorial text-2xl text-[#EDECE3] mt-1">Unavailable in Repository</h2>
          <p className="text-xs text-[#A0AA9C] mt-1 leading-relaxed max-w-3xl">
            {resData?.shelter_inventory_message ||
              'No verified Odisha authorized shelter inventory is bundled; synthetic shelters are never generated.'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {reservoirs.map((res) => (
          <div key={res.id} className="surface-matte rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-xs text-[#819A73] flex items-center gap-1.5">
                  <LifeBuoy className="w-3.5 h-3.5" />
                  {res.basin}
                </span>
                <h3 className="font-editorial text-2xl text-[#EDECE3] mt-1">{res.name}</h3>
              </div>
              <span className="text-xs font-medium text-[#A0AA9C]">Telemetry Unavailable</span>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#A0AA9C]/12 text-xs">
              <div>
                <span className="text-[#A0AA9C] block">Design Gates</span>
                <span className="text-[#EDECE3] font-semibold tabular-nums">{res.totalGates} spillway gates</span>
              </div>
              <div>
                <span className="text-[#A0AA9C] block">Full Reservoir Level</span>
                <span className="text-[#EDECE3] font-semibold tabular-nums">
                  {res.fullLevelFt !== null ? `${res.fullLevelFt.toFixed(1)} ft` : 'Unavailable'}
                </span>
              </div>
              <div>
                <span className="text-[#A0AA9C] block">Live Outflow</span>
                <span className="text-[#A0AA9C] font-semibold">Unavailable</span>
              </div>
            </div>

            <p className="text-[11.5px] text-[#A0AA9C] pt-1 leading-relaxed">{res.telemetryStatus}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-matte rounded-xl p-5 space-y-3">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Verified Official Portals</h3>
          <div className="space-y-2.5">
            {(resData?.official_links || []).map((link: any) => (
              <a
                key={link.url}
                href={link.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-start justify-between gap-3 rounded-lg bg-[#141A14] border border-[#A0AA9C]/12 p-3 hover:border-[#819A73]/50 transition-colors"
              >
                <div>
                  <div className="text-xs font-semibold text-[#EDECE3]">{link.name}</div>
                  <div className="text-[11px] text-[#A0AA9C] mt-0.5">{link.role}</div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-[#BBD0A8] shrink-0" />
              </a>
            ))}
          </div>
        </div>

        <div className="surface-matte rounded-xl p-5 space-y-3">
          <h3 className="font-editorial text-xl text-[#EDECE3] flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-[#819A73]" />
            Emergency Helplines
          </h3>
          <div className="space-y-2.5">
            {(resData?.helplines || []).map((h: any) => (
              <div key={h.number} className="flex items-center justify-between rounded-lg bg-[#141A14] border border-[#A0AA9C]/12 p-3 text-xs">
                <div>
                  <div className="font-semibold text-[#EDECE3]">{h.agency}</div>
                  <div className="text-[11px] text-[#A0AA9C]">{h.note}</div>
                </div>
                <span className="tech-num text-sm font-semibold text-[#BBD0A8] bg-[#29382B] px-3 py-1 rounded-md">
                  {h.number}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const DataExplorerView: React.FC<{ locations: MonitoringLocation[] }> = ({ locations }) => {
  const [catalog, setCatalog] = useState<any>(null);
  const [activeDataset, setActiveDataset] = useState('supervised');
  const [stationId, setStationId] = useState('ALL');
  const [preview, setPreview] = useState<any>(null);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    api.getDatasets().then(setCatalog);
  }, []);

  useEffect(() => {
    api.getDatasetPreview(activeDataset, stationId, 20, offset).then(setPreview);
  }, [activeDataset, stationId, offset]);

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {(catalog?.datasets || []).map((ds: any) => (
          <div key={ds.id} className="surface-matte rounded-xl p-4 space-y-2 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-[#EDECE3]">
                <Database className="w-3.5 h-3.5 text-[#819A73] shrink-0" />
                <span>{ds.name}</span>
              </div>
              <span className="tech-num text-[#BBD0A8] shrink-0">{ds.rows.toLocaleString()}</span>
            </div>
            <div className="tech-num text-[11px] text-[#C7B795]">{ds.file}</div>
            <div className="text-[11px] text-[#A0AA9C]">{ds.source} · {ds.stations} stations</div>
            <div className="text-[11px] text-[#A0AA9C]">{ds.qc_notes}</div>
          </div>
        ))}
      </div>

      <div className="surface-matte rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#A0AA9C]/12 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-editorial text-xl text-[#EDECE3]">Processed Dataset Record Preview</h3>
            <p className="text-xs text-[#A0AA9C]">
              {preview ? `Showing ${preview.rows?.length || 0} of ${preview.total_rows?.toLocaleString()} rows` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={activeDataset}
              onChange={(e) => {
                setOffset(0);
                setActiveDataset(e.target.value);
              }}
              className="h-8 rounded-lg bg-[#141A14] border border-[#A0AA9C]/20 px-2.5 text-[#EDECE3]"
            >
              <option value="supervised">odisha_supervised.csv</option>
              <option value="imd_daily">odisha_imd_daily.csv</option>
              <option value="test_predictions">test_predictions.csv</option>
              <option value="stations">odisha_stations.csv</option>
            </select>
            <select
              value={stationId}
              onChange={(e) => {
                setOffset(0);
                setStationId(e.target.value);
              }}
              className="h-8 rounded-lg bg-[#141A14] border border-[#A0AA9C]/20 px-2.5 text-[#EDECE3]"
            >
              <option value="ALL">All Stations</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.code} — {l.name}</option>
              ))}
            </select>
            <a
              href={`/api/datasets/export?dataset=${activeDataset}`}
              className="h-8 px-3 rounded-lg bg-[#29382B] hover:bg-[#344637] text-[#BBD0A8] font-medium inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </a>
          </div>
        </div>
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-[11px] tech-num">
            <thead className="sticky top-0 bg-[#141A14] text-[#A0AA9C] border-b border-[#A0AA9C]/14">
              <tr>
                {(preview?.columns || []).map((col: string) => (
                  <th key={col} className="py-2.5 px-3 whitespace-nowrap">{col}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#A0AA9C]/10">
              {(preview?.rows || []).map((row: any, i: number) => (
                <tr key={i} className="hover:bg-[#29382B]/20">
                  {(preview?.columns || []).map((col: string) => (
                    <td key={col} className="py-2 px-3 whitespace-nowrap text-[#EDECE3]">
                      {row[col] == null ? '—' : typeof row[col] === 'number' ? Number(row[col]).toFixed(3).replace(/\.000$/, '') : String(row[col])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[#A0AA9C]/12 text-xs text-[#A0AA9C]">
          <span>Offset: {offset}</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - 20))}
              className="px-3 py-1 rounded bg-[#141A14] border border-[#A0AA9C]/20 disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!preview || offset + 20 >= preview.total_rows}
              onClick={() => setOffset((o) => o + 20)}
              className="px-3 py-1 rounded bg-[#141A14] border border-[#A0AA9C]/20 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
