import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { ALL_LOCATIONS, HISTORICAL_EVENTS } from './src/data/odishaHydrometData';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

interface CachedLiveEntry {
  fetchedAt: string;
  stations: Record<string, StationWeatherPayload>;
}

export interface StationWeatherPayload {
  tempC: number | null;
  humidityPct: number | null;
  pressureHpa: number | null;
  windKmh: number | null;
  soilMoisturePct: number | null;
  elevationM: number;
  hourlyTrajectoryMm: Array<{
    hourOffset: number;
    label: string;
    rainfall24hMm: number;
    isForecast: boolean;
  }>;
}

const STEP_HOURS = [-24, -18, -12, -6, 0, 6, 12, 18, 24, 36, 48];
const STEP_LABELS = ['-24h', '-18h', '-12h', '-6h', 'Current', '+6h', '+12h', '+18h', '+24h', '+36h', '+48h'];

let liveCache: { expiresAt: number; payload: CachedLiveEntry } | null = null;
const historicalCache = new Map<
  string,
  { fetchedAt: string; eventDate: string; stations: Record<string, StationWeatherPayload> }
>();

function computeRolling24hSeries(
  hourlyPrecip: Array<number | null>,
  centerIdx: number,
): Array<{ hourOffset: number; label: string; rainfall24hMm: number; isForecast: boolean }> {
  return STEP_HOURS.map((offset, idx) => {
    const endIdx = Math.max(0, Math.min(hourlyPrecip.length - 1, centerIdx + offset));
    const startIdx = Math.max(0, endIdx - 23);
    let sum = 0;
    for (let i = startIdx; i <= endIdx; i++) {
      const val = hourlyPrecip[i];
      if (typeof val === 'number' && Number.isFinite(val)) {
        sum += val;
      }
    }
    return {
      hourOffset: offset,
      label: STEP_LABELS[idx],
      rainfall24hMm: Number(sum.toFixed(1)),
      isForecast: offset > 0,
    };
  });
}

async function fetchOpenMeteoBatch(
  url: string,
  targetHourIsoPrefix?: string,
): Promise<Record<string, StationWeatherPayload>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const raw = (await res.json()) as unknown;
    const list = Array.isArray(raw) ? raw : [raw];
    const stations: Record<string, StationWeatherPayload> = {};

    ALL_LOCATIONS.forEach((loc, idx) => {
      const item = list[idx];
      if (!item || !item.hourly || !Array.isArray(item.hourly.time)) return;

      const times: string[] = item.hourly.time;
      const precip: Array<number | null> = item.hourly.precipitation || [];
      const temps: Array<number | null> = item.hourly.temperature_2m || [];
      const hums: Array<number | null> = item.hourly.relative_humidity_2m || [];
      const press: Array<number | null> = item.hourly.surface_pressure || [];
      const winds: Array<number | null> = item.hourly.wind_speed_10m || [];
      const soils: Array<number | null> = item.hourly.soil_moisture_0_to_7cm || [];

      let centerIdx = 24;
      if (item.current?.time) {
        const curHourPrefix = String(item.current.time).slice(0, 13);
        const matchIdx = times.findIndex((t) => t.startsWith(curHourPrefix));
        if (matchIdx >= 0) centerIdx = matchIdx;
      } else if (targetHourIsoPrefix) {
        const matchIdx = times.findIndex((t) => t.startsWith(targetHourIsoPrefix));
        if (matchIdx >= 0) centerIdx = matchIdx;
      } else {
        centerIdx = Math.min(24, Math.max(0, times.length - 1));
      }

      const currentTemp =
        typeof item.current?.temperature_2m === 'number'
          ? item.current.temperature_2m
          : temps[centerIdx] ?? null;
      const currentHum =
        typeof item.current?.relative_humidity_2m === 'number'
          ? item.current.relative_humidity_2m
          : hums[centerIdx] ?? null;
      const currentPress =
        typeof item.current?.surface_pressure === 'number'
          ? item.current.surface_pressure
          : press[centerIdx] ?? null;
      const currentWind =
        typeof item.current?.wind_speed_10m === 'number'
          ? item.current.wind_speed_10m
          : winds[centerIdx] ?? null;
      const rawSoil = soils[centerIdx];
      const soilMoisturePct =
        typeof rawSoil === 'number' && Number.isFinite(rawSoil)
          ? Number((rawSoil * 100).toFixed(1))
          : null;

      stations[loc.id] = {
        tempC: typeof currentTemp === 'number' ? Number(currentTemp.toFixed(1)) : null,
        humidityPct: typeof currentHum === 'number' ? Number(currentHum.toFixed(0)) : null,
        pressureHpa: typeof currentPress === 'number' ? Number(currentPress.toFixed(1)) : null,
        windKmh: typeof currentWind === 'number' ? Math.round(currentWind) : null,
        soilMoisturePct,
        elevationM:
          typeof item.elevation === 'number' && Number.isFinite(item.elevation)
            ? Math.round(item.elevation)
            : loc.elevationM,
        hourlyTrajectoryMm: computeRolling24hSeries(precip, centerIdx),
      };
    });

    return stations;
  } finally {
    clearTimeout(timeout);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/weather/live', async (_req, res) => {
    if (liveCache && Date.now() < liveCache.expiresAt) {
      res.json({
        available: true,
        source: 'Open-Meteo ECMWF/GFS Live Feed',
        fetchedAt: liveCache.payload.fetchedAt,
        stations: liveCache.payload.stations,
      });
      return;
    }

    const lats = ALL_LOCATIONS.map((l) => l.lat.toFixed(4)).join(',');
    const lons = ALL_LOCATIONS.map((l) => l.lon.toFixed(4)).join(',');
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
      `&current=temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,precipitation` +
      `&hourly=precipitation,temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,soil_moisture_0_to_7cm` +
      `&past_days=2&forecast_days=3&timezone=Asia%2FKolkata`;

    try {
      const stations = await fetchOpenMeteoBatch(url);
      if (Object.keys(stations).length === 0) {
        throw new Error('No station records returned from Open-Meteo');
      }
      const fetchedAt = new Date().toISOString();
      liveCache = {
        expiresAt: Date.now() + 5 * 60 * 1000,
        payload: { fetchedAt, stations },
      };
      res.json({
        available: true,
        source: 'Open-Meteo ECMWF/GFS Live Feed',
        fetchedAt,
        stations,
      });
    } catch (err) {
      res.json({
        available: false,
        source: 'Open-Meteo ECMWF/GFS Live Feed',
        error: err instanceof Error ? err.message : 'Weather feed unreachable',
        stations: {},
      });
    }
  });

  app.get('/api/weather/historical', async (req, res) => {
    const eventId = String(req.query.eventId || HISTORICAL_EVENTS[0].id);
    const ev = HISTORICAL_EVENTS.find((e) => e.id === eventId) || HISTORICAL_EVENTS[0];

    const cached = historicalCache.get(ev.id);
    if (cached) {
      res.json({
        available: true,
        source: 'Open-Meteo ERA5 Reanalysis Archive',
        eventId: ev.id,
        ...cached,
      });
      return;
    }

    const lats = ALL_LOCATIONS.map((l) => l.lat.toFixed(4)).join(',');
    const lons = ALL_LOCATIONS.map((l) => l.lon.toFixed(4)).join(',');
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lats}&longitude=${lons}` +
      `&start_date=${ev.startDate}&end_date=${ev.endDate}` +
      `&hourly=precipitation,temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,soil_moisture_0_to_7cm` +
      `&timezone=Asia%2FKolkata`;

    try {
      const stations = await fetchOpenMeteoBatch(url, ev.peakHourPrefix);
      if (Object.keys(stations).length === 0) {
        throw new Error('No historical ERA5 records returned');
      }
      const entry = {
        fetchedAt: new Date().toISOString(),
        eventDate: ev.dateLabel,
        stations,
      };
      historicalCache.set(ev.id, entry);
      res.json({
        available: true,
        source: 'Open-Meteo ERA5 Reanalysis Archive',
        eventId: ev.id,
        ...entry,
      });
    } catch (err) {
      res.json({
        available: false,
        source: 'Open-Meteo ERA5 Reanalysis Archive',
        eventId: ev.id,
        error: err instanceof Error ? err.message : 'Historical archive unreachable',
        stations: {},
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Jal-Sanketh server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
