import {
  MonitoringLocation,
  ScenarioParams,
  SeverityTier,
} from '../types/hydromet';

export function classifyRainfallSeverity(mm: number | null): SeverityTier {
  if (mm === null || !Number.isFinite(mm)) return 'Unavailable';
  if (mm >= 115.6) return 'Critical';
  if (mm >= 64.5) return 'High';
  if (mm >= 15.6) return 'Moderate';
  return 'Low';
}

export function classifyRainfallLabel(mm: number | null): string {
  if (mm === null || !Number.isFinite(mm)) return 'Telemetry Unavailable';
  if (mm >= 204.5) return 'Extremely Heavy Rainfall';
  if (mm >= 115.6) return 'Very Heavy Rainfall';
  if (mm >= 64.5) return 'Heavy Rainfall';
  if (mm >= 15.6) return 'Moderate Rainfall';
  if (mm >= 2.5) return 'Light Rainfall';
  if (mm >= 0.1) return 'Very Light Rain';
  return 'Dry / Trace Conditions';
}

export function getLocationRainfallAtStep(
  location: MonitoringLocation,
  timeStepIndex: number,
  multiplier: number,
): number | null {
  const pt = location.trajectory[timeStepIndex] || location.trajectory[4];
  if (!pt || pt.rainfall24hMm === null || !Number.isFinite(pt.rainfall24hMm)) {
    return null;
  }
  return Number((pt.rainfall24hMm * multiplier).toFixed(1));
}

export function computeEffectiveMultiplier(
  mode: 'live' | 'historical' | 'scenario',
  scenario: ScenarioParams,
): number {
  if (mode === 'scenario') {
    return Number(scenario.rainfallMultiplier.toFixed(2));
  }
  return 1.0;
}

export interface BasinSummaryMetrics {
  peakLocation: MonitoringLocation | null;
  peakRainfallMm: number | null;
  basinMeanMm: number | null;
  reportingCount: number;
  heavyCount: number;
}

export function computeBasinSummary(
  locations: MonitoringLocation[],
  timeStepIndex: number,
  multiplier: number,
): BasinSummaryMetrics {
  let peakLocation: MonitoringLocation | null = null;
  let peakVal = -1;
  let sum = 0;
  let reportingCount = 0;
  let heavyCount = 0;

  for (const loc of locations) {
    const val = getLocationRainfallAtStep(loc, timeStepIndex, multiplier);
    if (val === null) continue;
    reportingCount++;
    sum += val;
    if (val > peakVal) {
      peakVal = val;
      peakLocation = loc;
    }
    if (val >= 64.5) {
      heavyCount++;
    }
  }

  if (reportingCount === 0) {
    return {
      peakLocation: null,
      peakRainfallMm: null,
      basinMeanMm: null,
      reportingCount: 0,
      heavyCount: 0,
    };
  }

  return {
    peakLocation,
    peakRainfallMm: Number(peakVal.toFixed(1)),
    basinMeanMm: Number((sum / reportingCount).toFixed(1)),
    reportingCount,
    heavyCount,
  };
}

export function computeEffectiveSoilMoisture(
  location: MonitoringLocation,
  overridePct: number | null,
): number | null {
  if (overridePct !== null) {
    return Number(overridePct.toFixed(1));
  }
  return location.soilMoisturePct;
}

export function buildGeoJsonExport(
  locations: MonitoringLocation[],
  timeStepIndex: number,
  multiplier: number,
  contextLabel: string,
) {
  return {
    type: 'FeatureCollection',
    metadata: {
      source: 'Jal-Sanketh Environmental Intelligence (Odisha)',
      context: contextLabel,
      crs: 'EPSG:4326',
      exportedAt: new Date().toISOString(),
    },
    features: locations.map((loc) => {
      const rainfall24hMm = getLocationRainfallAtStep(loc, timeStepIndex, multiplier);
      return {
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [loc.lon, loc.lat, loc.elevationM],
        },
        properties: {
          code: loc.code,
          name: loc.name,
          district: loc.district,
          basin: loc.basin,
          rainfall24hMm,
          mlPredictedMm: loc.mlPredictedMm ?? null,
          mlObservedMm: loc.mlObservedMm ?? null,
          mlHeavyScore: loc.mlHeavyScore ?? null,
          severity: classifyRainfallSeverity(rainfall24hMm),
          tempC: loc.conditions.tempC,
          humidityPct: loc.conditions.humidityPct,
          pressureHpa: loc.conditions.pressureHpa,
          windKmh: loc.conditions.windKmh,
        },
      };
    }),
  };
}
