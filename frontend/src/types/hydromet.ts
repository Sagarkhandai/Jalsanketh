export type WorkspaceView =
  | 'overview'
  | 'rainfall-intelligence'
  | 'explore-map'
  | 'historical-analytics'
  | 'model-performance'
  | 'flood-susceptibility'
  | 'early-warnings'
  | 'scenario-simulator'
  | 'emergency-resources'
  | 'data-explorer';

export type ProjectionMode = '3d' | 'plan';
export type ForecastContextMode = 'live' | 'historical' | 'scenario';
export type HistoricalSourceMode = 'ml_replay' | 'era5';
export type SeverityTier = 'Critical' | 'High' | 'Moderate' | 'Low' | 'Unavailable';

export interface LayerVisibility {
  rivers: boolean;
  terrainRelief: boolean;
  rainfallContours: boolean;
  districts: boolean;
}

export interface WeatherConditions {
  tempC: number | null;
  humidityPct: number | null;
  pressureHpa: number | null;
  windKmh: number | null;
}

export interface TrajectoryPoint {
  hourOffset: number;
  label: string;
  rainfall24hMm: number | null;
  isForecast: boolean;
}

export interface MonitoringLocation {
  id: string;
  code: string;
  name: string;
  district: string;
  basin: string;
  subBasin: string;
  lat: number;
  lon: number;
  gridLat: number;
  gridLon: number;
  elevationM: number;
  worldPos: [number, number];
  conditions: WeatherConditions;
  soilMoisturePct: number | null;
  trajectory: TrajectoryPoint[];
  isFeatured: boolean;
  dataAvailable: boolean;
  mlPredictedMm?: number | null;
  mlObservedMm?: number | null;
  mlHeavyScore?: number | null;
  mlPredictedHeavy?: number | null;
  mlIssueDate?: string;
  mlTargetDate?: string | null;
}

export interface PublicAdvisory {
  id: string;
  title: string;
  region: string;
  issuedAt: string;
  severity: 'Critical' | 'High' | 'Moderate' | 'Low';
  summary: string;
  source: string;
  acknowledged: boolean;
  kind?: 'threshold' | 'issued';
}

export interface ReservoirResource {
  id: string;
  name: string;
  basin: string;
  totalGates: number;
  fullLevelFt: number | null;
  telemetryAvailable: boolean;
  telemetryStatus: string;
}

export interface HistoricalEvent {
  id: string;
  title: string;
  dateLabel: string;
  startDate: string;
  endDate: string;
  peakHourPrefix: string;
  basinFocus: string;
  peakLocationCode: string;
  description: string;
}

export interface ScenarioParams {
  rainfallMultiplier: number;
  soilSaturationOverride: number | null;
  handM: number | null;
  slopeDeg: number | null;
  imperviousFraction: number | null;
  includeTerrain: boolean;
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
