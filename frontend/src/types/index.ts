export type OperatingMode = 'replay' | 'live_nwp';

export type NavPage =
  | 'command-center'
  | 'rainfall-intelligence'
  | 'gis-map'
  | 'ml-analytics'
  | 'historical-analytics'
  | 'flood-susceptibility'
  | 'alerts'
  | 'what-if'
  | 'emergency-resources'
  | 'data-explorer'
  | 'system-settings';

export interface StationMeta {
  location_id: string;
  name: string;
  district: string;
  latitude: number;
  longitude: number;
  grid_latitude: number;
  grid_longitude: number;
  imd_days?: number;
  mean_2025_mm?: number;
  max_2025_mm?: number;
  total_2025_mm?: number;
  heavy_days_2025?: number;
  supervised_rows?: number;
  mean_temp_c?: number;
  mean_humidity_pct?: number;
}

export interface StationForecastRecord {
  location_id: string;
  name: string;
  district: string;
  latitude: number;
  longitude: number;
  grid_latitude?: number;
  grid_longitude?: number;
  status: 'available' | 'unavailable';
  issue_date?: string;
  target_date?: string | null;
  predicted_mm?: number | null;
  observed_mm?: number | null;
  rainfall_mm?: number | null;
  heavy_score?: number | null;
  predicted_heavy?: number | null;
  observed_heavy?: number | null;
  intensity_category: string;
  observed_category?: string;
  risk_tier: 'Low' | 'Moderate' | 'High' | 'Critical' | 'Unavailable';
  temperature_c?: number | null;
  humidity_pct?: number | null;
  wind_speed_kmh?: number | null;
  solar_wm2?: number | null;
  temp_mean_c?: number | null;
  temp_max_c?: number | null;
  temp_min_c?: number | null;
  humidity_mean_pct?: number | null;
  pressure_mean_hpa?: number | null;
  wind_speed_max_kmh?: number | null;
  wind_dir_deg?: number | null;
  source?: string;
  validity_period?: string;
  window_start?: string;
  window_end?: string;
  retrieved_at?: string;
  reason?: string;
}

export interface PrototypeAdvisory {
  alert_id: string;
  location_id: string;
  location: string;
  district: string;
  mode: string;
  severity: string;
  predicted_mm?: number | null;
  observed_mm?: number | null;
  heavy_score?: number | null;
  trigger: string;
  issued_at: string;
  valid_to: string;
  precaution: string;
  status: string;
  acknowledged?: boolean;
  acknowledgement?: {
    acknowledged_by: string;
    note?: string | null;
    acknowledged_at: string;
  } | null;
}

export interface DashboardSummary {
  mode: OperatingMode;
  issue_date?: string;
  target_date?: string | null;
  fetched_at?: string | null;
  cached?: boolean;
  error?: string | null;
  note?: string;
  kpis: Record<string, any>;
  stations: StationForecastRecord[];
  intensity_distribution?: { category: string; count: number }[];
  district_ranking?: {
    District: string;
    station_count: number;
    max_predicted_mm: number;
    mean_predicted_mm: number;
    max_observed_mm: number;
  }[];
  advisories: PrototypeAdvisory[];
}

export interface ReplayDateEntry {
  issue_date: string;
  target_date: string;
  station_count: number;
  max_observed_mm: number;
  mean_observed_mm: number;
  max_predicted_mm: number;
  heavy_observed: number;
  heavy_predicted: number;
}
