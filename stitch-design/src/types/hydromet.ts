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
  hourOffset: number; // -24 to +48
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
  elevationM: number;
  worldPos: [number, number];
  conditions: WeatherConditions;
  soilMoisturePct: number | null;
  trajectory: TrajectoryPoint[];
  isFeatured: boolean;
  dataAvailable: boolean;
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
  rainfallMultiplier: number; // 0.6 to 1.8
  soilSaturationOverride: number | null; // null = use live soil moisture feed
}
