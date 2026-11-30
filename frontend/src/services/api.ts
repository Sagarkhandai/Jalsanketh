import { ALL_LOCATIONS, HISTORICAL_EVENTS } from '../data/odishaHydrometData';
import { ReplayDateEntry } from '../types/hydromet';

const STEP_HOURS = [-24, -18, -12, -6, 0, 6, 12, 18, 24, 36, 48];
const STEP_LABELS = ['-24h', '-18h', '-12h', '-6h', 'Current', '+6h', '+12h', '+18h', '+24h', '+36h', '+48h'];

function rolling24hSeries(precip: Array<number | null>, centerIdx: number) {
  const n = precip.length;
  return STEP_HOURS.map((offset, idx) => {
    const endIdx = Math.max(0, Math.min(n - 1, centerIdx + offset));
    const startIdx = Math.max(0, endIdx - 23);
    let total = 0;
    for (let i = startIdx; i <= endIdx; i++) {
      const val = precip[i];
      if (typeof val === 'number' && Number.isFinite(val)) total += val;
    }
    return {
      hourOffset: offset,
      label: STEP_LABELS[idx],
      rainfall24hMm: Number(total.toFixed(1)),
      isForecast: offset > 0,
    };
  });
}

async function fetchOpenMeteoFromBrowser(url: string, targetHourPrefix?: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const raw = await res.json();
  const items = Array.isArray(raw) ? raw : [raw];
  const stations: Record<string, any> = {};

  ALL_LOCATIONS.forEach((loc, idx) => {
    const item = items[idx];
    const times: string[] = item?.hourly?.time || [];
    if (!times.length) return;
    const precip = item.hourly.precipitation || [];
    const temps = item.hourly.temperature_2m || [];
    const hums = item.hourly.relative_humidity_2m || [];
    const press = item.hourly.surface_pressure || [];
    const winds = item.hourly.wind_speed_10m || [];
    const soils = item.hourly.soil_moisture_0_to_7cm || [];

    let centerIdx = Math.min(24, Math.max(0, times.length - 1));
    if (item.current?.time) {
      const prefix = String(item.current.time).slice(0, 13);
      const m = times.findIndex((t) => t.startsWith(prefix));
      if (m >= 0) centerIdx = m;
    } else if (targetHourPrefix) {
      const m = times.findIndex((t) => t.startsWith(targetHourPrefix));
      if (m >= 0) centerIdx = m;
    }

    const pick = (curKey: string, arr: any[], d: number) => {
      const v = typeof item.current?.[curKey] === 'number' ? item.current[curKey] : arr[centerIdx];
      return typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(d)) : null;
    };
    const rawSoil = soils[centerIdx];
    stations[loc.id] = {
      tempC: pick('temperature_2m', temps, 1),
      humidityPct: pick('relative_humidity_2m', hums, 0),
      pressureHpa: pick('surface_pressure', press, 1),
      windKmh: pick('wind_speed_10m', winds, 0),
      soilMoisturePct: typeof rawSoil === 'number' && Number.isFinite(rawSoil) ? Number((rawSoil * 100).toFixed(1)) : null,
      elevationM: typeof item.elevation === 'number' ? Math.round(item.elevation) : loc.elevationM,
      hourlyTrajectoryMm: rolling24hSeries(precip, centerIdx),
    };
  });
  return stations;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      detail = err.detail || detail;
    } catch {
      // ignore parse error
    }
    throw new Error(detail);
  }
  return res.json();
}

export const api = {
  getHealth: () => request<any>('/api/health'),
  getStations: () => request<any>('/api/stations'),
  getReplayDates: () => request<{ default_date: string; count: number; dates: ReplayDateEntry[] }>('/api/replay/dates'),
  getDashboardSummary: (mode: 'replay' | 'live_nwp', date: string, refresh = false) =>
    request<any>(`/api/dashboard/summary?mode=${mode}&date=${encodeURIComponent(date)}&refresh=${refresh}`),
  getLiveWeather: async (refresh = false) => {
    try {
      const backend = await request<any>(`/api/weather/live?refresh=${refresh}`);
      if (backend?.available) return backend;
    } catch {
      // fall through to direct browser Open-Meteo fetch (bypasses shared cloud IP rate-limits)
    }
    const lats = ALL_LOCATIONS.map((l) => l.lat.toFixed(4)).join(',');
    const lons = ALL_LOCATIONS.map((l) => l.lon.toFixed(4)).join(',');
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
      `&current=temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,precipitation` +
      `&hourly=precipitation,temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,soil_moisture_0_to_7cm` +
      `&past_days=2&forecast_days=3&timezone=Asia%2FKolkata`;
    const stations = await fetchOpenMeteoFromBrowser(url);
    return {
      available: Object.keys(stations).length > 0,
      source: 'Open-Meteo ECMWF/GFS Live Feed (Client)',
      fetchedAt: new Date().toISOString(),
      stations,
    };
  },
  getHistoricalEra5: async (eventId: string) => {
    try {
      const backend = await request<any>(`/api/weather/historical?eventId=${encodeURIComponent(eventId)}`);
      if (backend?.available) return backend;
    } catch {
      // fall through to direct browser ERA5 fetch
    }
    const ev = HISTORICAL_EVENTS.find((e) => e.id === eventId) || HISTORICAL_EVENTS[0];
    const lats = ALL_LOCATIONS.map((l) => l.lat.toFixed(4)).join(',');
    const lons = ALL_LOCATIONS.map((l) => l.lon.toFixed(4)).join(',');
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lats}&longitude=${lons}` +
      `&start_date=${ev.startDate}&end_date=${ev.endDate}` +
      `&hourly=precipitation,temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,soil_moisture_0_to_7cm` +
      `&timezone=Asia%2FKolkata`;
    const stations = await fetchOpenMeteoFromBrowser(url, ev.peakHourPrefix);
    return {
      available: Object.keys(stations).length > 0,
      source: 'Open-Meteo ERA5 Reanalysis Archive (Client)',
      eventId: ev.id,
      stations,
    };
  },
  getHourlyNwp: (stationId: string) => request<any>(`/api/weather/hourly?station_id=${encodeURIComponent(stationId)}`),
  getModelMetrics: () => request<any>('/api/models/metrics'),
  getModelPredictions: (issueDate?: string, stationId?: string) => {
    const params = new URLSearchParams();
    if (issueDate) params.set('issue_date', issueDate);
    if (stationId) params.set('station_id', stationId);
    return request<any>(`/api/models/predictions?${params.toString()}`);
  },
  getHistorical: (stationId = 'ALL', district = 'ALL', startDate = '', endDate = '') => {
    const params = new URLSearchParams({ station_id: stationId, district });
    if (startDate) params.set('start_date', startDate);
    if (endDate) params.set('end_date', endDate);
    return request<any>(`/api/historical?${params.toString()}`);
  },
  getHydrology: () => request<any>('/api/hydrology'),
  getDatasets: () => request<any>('/api/datasets'),
  getDatasetPreview: (dataset: string, stationId = 'ALL', limit = 25, offset = 0) =>
    request<any>(
      `/api/datasets/preview?dataset=${encodeURIComponent(dataset)}&station_id=${encodeURIComponent(stationId)}&limit=${limit}&offset=${offset}`,
    ),
  getAlerts: (mode: 'replay' | 'live_nwp', date: string) =>
    request<any>(`/api/alerts?mode=${mode}&date=${encodeURIComponent(date)}`),
  acknowledgeAlert: (alertId: string, acknowledgedBy: string, note?: string) =>
    request<any>('/api/alerts/acknowledge', {
      method: 'POST',
      body: JSON.stringify({ alert_id: alertId, acknowledged_by: acknowledgedBy, note }),
    }),
  issueAdvisory: (payload: { title: string; region: string; severity: string; summary: string; source?: string }) =>
    request<any>('/api/alerts/issue', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  simulate: (payload: {
    rainfall_mm: number | null;
    hand_m: number | null;
    slope_deg: number | null;
    impervious_fraction: number | null;
    antecedent_mm?: number | null;
    soil_moisture_fraction?: number | null;
  }) =>
    request<any>('/api/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  predictCustom: (features: Record<string, number | null>) =>
    request<any>('/api/predict', {
      method: 'POST',
      body: JSON.stringify({ mode: 'custom', features }),
    }),
  getResources: () => request<any>('/api/resources'),
};
