import { ReplayDateEntry } from '../types/hydromet';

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
  getLiveWeather: (refresh = false) => request<any>(`/api/weather/live?refresh=${refresh}`),
  getHistoricalEra5: (eventId: string) => request<any>(`/api/weather/historical?eventId=${encodeURIComponent(eventId)}`),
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
