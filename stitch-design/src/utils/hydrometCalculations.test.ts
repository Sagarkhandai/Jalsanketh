import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGeoJsonExport,
  classifyRainfallLabel,
  classifyRainfallSeverity,
  computeBasinSummary,
  computeEffectiveMultiplier,
  computeEffectiveSoilMoisture,
} from './hydrometCalculations';
import { ALL_LOCATIONS } from '../data/odishaHydrometData';
import { MonitoringLocation } from '../types/hydromet';

function makeLocationWithRain(
  base: MonitoringLocation,
  rainMm: number | null,
  soilPct: number | null = 34.2,
): MonitoringLocation {
  return {
    ...base,
    dataAvailable: rainMm !== null,
    soilMoisturePct: soilPct,
    trajectory: base.trajectory.map((pt) => ({
      ...pt,
      rainfall24hMm: rainMm,
    })),
  };
}

test('classifyRainfallSeverity categorizes thresholds and unavailable states accurately', () => {
  assert.equal(classifyRainfallSeverity(168.4), 'Critical');
  assert.equal(classifyRainfallSeverity(112.0), 'High');
  assert.equal(classifyRainfallSeverity(62.1), 'Moderate');
  assert.equal(classifyRainfallSeverity(18.0), 'Low');
  assert.equal(classifyRainfallSeverity(null), 'Unavailable');
});

test('classifyRainfallLabel returns honest descriptors including dry and unavailable', () => {
  assert.equal(classifyRainfallLabel(150), 'Very Heavy Rainfall');
  assert.equal(classifyRainfallLabel(90), 'Heavy Rainfall');
  assert.equal(classifyRainfallLabel(60), 'Moderate to Heavy');
  assert.equal(classifyRainfallLabel(20), 'Light to Moderate');
  assert.equal(classifyRainfallLabel(0), 'Dry Conditions');
  assert.equal(classifyRainfallLabel(null), 'Telemetry Unavailable');
});

test('computeEffectiveMultiplier applies scaling only in scenario mode', () => {
  const scenario = {
    rainfallMultiplier: 1.35,
    soilSaturationOverride: null,
  };
  assert.equal(computeEffectiveMultiplier('live', scenario), 1.0);
  assert.equal(computeEffectiveMultiplier('historical', scenario), 1.0);
  assert.equal(computeEffectiveMultiplier('scenario', scenario), 1.35);
});

test('computeBasinSummary computes arithmetic mean from available station data and handles unavailable', () => {
  const emptySummary = computeBasinSummary(ALL_LOCATIONS, 4, 1.0);
  assert.equal(emptySummary.reportingCount, 0);
  assert.equal(emptySummary.peakRainfallMm, null);
  assert.equal(emptySummary.basinMeanMm, null);

  const populated = [
    makeLocationWithRain(ALL_LOCATIONS[0], 100.0),
    makeLocationWithRain(ALL_LOCATIONS[1], 50.0),
    makeLocationWithRain(ALL_LOCATIONS[2], null),
  ];
  const summary = computeBasinSummary(populated, 4, 1.0);
  assert.equal(summary.reportingCount, 2);
  assert.equal(summary.peakLocation?.code, ALL_LOCATIONS[0].code);
  assert.equal(summary.peakRainfallMm, 100.0);
  assert.equal(summary.basinMeanMm, 75.0);
  assert.equal(summary.heavyCount, 1);
});

test('soil moisture respects live feed or explicit scenario override', () => {
  const loc = makeLocationWithRain(ALL_LOCATIONS[0], 40, 32.5);
  assert.equal(computeEffectiveSoilMoisture(loc, null), 32.5);
  assert.equal(computeEffectiveSoilMoisture(loc, 78), 78);
});

test('buildGeoJsonExport produces valid EPSG:4326 GeoJSON features', () => {
  const geo = buildGeoJsonExport(ALL_LOCATIONS, 4, 1.0, 'Live Weather Forecast');
  assert.equal(geo.type, 'FeatureCollection');
  assert.equal(geo.features.length, ALL_LOCATIONS.length);
  assert.equal(geo.features[0].geometry.type, 'Point');
});
