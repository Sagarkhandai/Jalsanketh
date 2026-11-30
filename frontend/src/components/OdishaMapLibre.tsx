import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { Compass, Maximize2, Minimize2, RotateCcw, Satellite, Search, X } from 'lucide-react';
import { ForecastContextMode, HistoricalSourceMode, MonitoringLocation } from '../types/hydromet';
import { getLocationRainfallAtStep } from '../utils/hydrometCalculations';

interface RiverStation {
  station: string;
  district: string;
  river: string;
  basin: string;
  latitude: number;
  longitude: number;
  mean_m3s: number;
  max_m3s: number;
  records: number;
}

interface GwlStation {
  station: string;
  district: string;
  basin: string;
  latitude: number;
  longitude: number;
  rl_msl_m: number | null;
  mean_depth_m: number;
  records: number;
}

interface OdishaMapLibreProps {
  locations: MonitoringLocation[];
  selectedLocationId: string;
  onSelectLocation: (id: string) => void;
  contextMode: ForecastContextMode;
  historicalSource: HistoricalSourceMode;
  timeStepIndex: number;
  multiplier: number;
  riverStations: RiverStation[];
  gwlStations: GwlStation[];
  onSwitchTo3D?: () => void;
}

const ODISHA_CENTER: [number, number] = [84.4, 20.45];

function severityHex(mm: number | null): string {
  if (mm === null || !Number.isFinite(mm)) return '#A0AA9C';
  if (mm >= 115.6) return '#B85A4A';
  if (mm >= 64.5) return '#C88D55';
  if (mm >= 15.6) return '#C7B795';
  return '#819A73';
}

type BasemapStyle = 'satellite' | 'street' | 'dark';

export const OdishaMapLibre: React.FC<OdishaMapLibreProps> = ({
  locations,
  selectedLocationId,
  onSelectLocation,
  contextMode,
  historicalSource,
  timeStepIndex,
  multiplier,
  riverStations,
  gwlStations,
  onSwitchTo3D,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  const [basemap, setBasemap] = useState<BasemapStyle>('satellite');
  const [tilted3D, setTilted3D] = useState(false);
  const [showStations, setShowStations] = useState(true);
  const [showRivers, setShowRivers] = useState(false);
  const [showGwl, setShowGwl] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const districts = useMemo(
    () => ['ALL', ...Array.from(new Set(locations.map((l) => l.district))).sort()],
    [locations],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return locations.filter((l) => {
      const okD = districtFilter === 'ALL' || l.district === districtFilter;
      const okQ =
        !q ||
        l.name.toLowerCase().includes(q) ||
        l.district.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q);
      return okD && okQ;
    });
  }, [locations, districtFilter, searchQuery]);

  // Initialize MapLibre GL JS with Real Satellite + Street + Obsidian Dark raster layers
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          esriSat: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            attribution: 'Tiles &copy; Esri — World Imagery',
          },
          esriLabels: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
          },
          esriStreet: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            attribution: 'Tiles &copy; Esri — World Street Map',
          },
          esriDark: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            attribution: 'Tiles &copy; Esri — Dark Gray Canvas',
          },
        },
        layers: [
          {
            id: 'layer-satellite',
            type: 'raster',
            source: 'esriSat',
            layout: { visibility: 'visible' },
          },
          {
            id: 'layer-street',
            type: 'raster',
            source: 'esriStreet',
            layout: { visibility: 'none' },
          },
          {
            id: 'layer-dark',
            type: 'raster',
            source: 'esriDark',
            layout: { visibility: 'none' },
            paint: {
              'raster-hue-rotate': 45,
              'raster-saturation': -0.25,
              'raster-brightness-max': 0.85,
            },
          },
          {
            id: 'layer-labels',
            type: 'raster',
            source: 'esriLabels',
            layout: { visibility: 'visible' },
          },
        ],
      },
      center: ODISHA_CENTER,
      zoom: 6.5,
      minZoom: 5.5,
      maxZoom: 17,
      pitch: 0,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemap visibility cleanly without destroying markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      map.setLayoutProperty('layer-satellite', 'visibility', basemap === 'satellite' ? 'visible' : 'none');
      map.setLayoutProperty('layer-labels', 'visibility', basemap === 'satellite' || basemap === 'dark' ? 'visible' : 'none');
      map.setLayoutProperty('layer-street', 'visibility', basemap === 'street' ? 'visible' : 'none');
      map.setLayoutProperty('layer-dark', 'visibility', basemap === 'dark' ? 'visible' : 'none');
    };
    if (map.isStyleLoaded()) apply();
    else map.once('load', apply);
  }, [basemap]);

  // Toggle 3D angled pitch
  useEffect(() => {
    mapRef.current?.easeTo({ pitch: tilted3D ? 45 : 0, duration: 500 });
  }, [tilted3D]);

  useEffect(() => {
    const t = setTimeout(() => mapRef.current?.resize(), 120);
    return () => clearTimeout(t);
  }, [isFullscreen]);

  // Update IMD 0.25° GeoJSON grid cells
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyGrid = () => {
      const seen = new Set<string>();
      const features: any[] = [];
      if (showGrid) {
        filtered.forEach((l) => {
          const key = `${l.gridLat},${l.gridLon}`;
          if (seen.has(key)) return;
          seen.add(key);
          const h = 0.125;
          features.push({
            type: 'Feature',
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [l.gridLon - h, l.gridLat - h],
                  [l.gridLon + h, l.gridLat - h],
                  [l.gridLon + h, l.gridLat + h],
                  [l.gridLon - h, l.gridLat + h],
                  [l.gridLon - h, l.gridLat - h],
                ],
              ],
            },
          });
        });
      }

      const data = { type: 'FeatureCollection', features } as GeoJSON.FeatureCollection;
      if (map.getSource('imd-grid')) {
        (map.getSource('imd-grid') as maplibregl.GeoJSONSource).setData(data);
      } else {
        map.addSource('imd-grid', { type: 'geojson', data });
        map.addLayer({
          id: 'imd-grid-fill',
          type: 'fill',
          source: 'imd-grid',
          paint: { 'fill-color': '#819A73', 'fill-opacity': 0.14 },
        });
        map.addLayer({
          id: 'imd-grid-line',
          type: 'line',
          source: 'imd-grid',
          paint: { 'line-color': '#BBD0A8', 'line-width': 1.2, 'line-opacity': 0.65 },
        });
      }
    };

    if (map.isStyleLoaded()) applyGrid();
    else map.once('load', applyGrid);
  }, [showGrid, filtered]);

  // Update markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const isMlReplay = contextMode === 'historical' && historicalSource === 'ml_replay';

    if (showRivers) {
      riverStations.forEach((r) => {
        const el = document.createElement('div');
        el.style.width = '10px';
        el.style.height = '10px';
        el.style.borderRadius = '2px';
        el.style.transform = 'rotate(45deg)';
        el.style.background = '#819A73';
        el.style.border = '1.5px solid #EDECE3';
        el.style.cursor = 'pointer';

        const popup = new maplibregl.Popup({ offset: 12 }).setHTML(`
          <div style="font-size:12px;min-width:190px;">
            <div style="font-size:10px;color:#819A73;font-weight:600;">NWDP RIVER DISCHARGE</div>
            <div style="font-weight:700;font-size:13px;margin:2px 0;">${r.station}</div>
            <div style="color:#A0AA9C;">${r.river} · ${r.basin}</div>
            <div style="margin-top:6px;">Mean: <b>${r.mean_m3s} m³/s</b> · Peak: <b>${r.max_m3s} m³/s</b></div>
          </div>
        `);
        markersRef.current.push(
          new maplibregl.Marker({ element: el }).setLngLat([r.longitude, r.latitude]).setPopup(popup).addTo(map),
        );
      });
    }

    if (showGwl) {
      gwlStations.forEach((g) => {
        const el = document.createElement('div');
        el.style.width = '10px';
        el.style.height = '10px';
        el.style.borderRadius = '9999px';
        el.style.background = '#C7B795';
        el.style.border = '1.5px solid #101310';
        el.style.cursor = 'pointer';

        const popup = new maplibregl.Popup({ offset: 12 }).setHTML(`
          <div style="font-size:12px;min-width:185px;">
            <div style="font-size:10px;color:#C7B795;font-weight:600;">NWDP GROUNDWATER TELEMETRY</div>
            <div style="font-weight:700;font-size:13px;margin:2px 0;">${g.station}</div>
            <div style="color:#A0AA9C;">${g.basin} · ${g.district}</div>
            <div style="margin-top:6px;">Mean depth: <b>${g.mean_depth_m} m</b> · RL: <b>${g.rl_msl_m ?? 'N/A'} m</b></div>
          </div>
        `);
        markersRef.current.push(
          new maplibregl.Marker({ element: el }).setLngLat([g.longitude, g.latitude]).setPopup(popup).addTo(map),
        );
      });
    }

    if (showStations) {
      filtered.forEach((loc) => {
        const rain = isMlReplay
          ? loc.mlPredictedMm ?? null
          : getLocationRainfallAtStep(loc, timeStepIndex, multiplier);
        const obs = isMlReplay ? loc.mlObservedMm ?? null : null;
        const color = severityHex(obs ?? rain);
        const selected = loc.id === selectedLocationId;

        const el = document.createElement('button');
        el.type = 'button';
        el.style.display = 'flex';
        el.style.alignItems = 'center';
        el.style.gap = '6px';
        el.style.padding = selected ? '3px 8px' : '2px 6px';
        el.style.borderRadius = '9999px';
        el.style.background = selected ? 'rgba(25, 34, 26, 0.96)' : 'rgba(20, 26, 20, 0.88)';
        el.style.border = selected ? '1.5px solid #BBD0A8' : '1px solid rgba(160, 170, 156, 0.35)';
        el.style.boxShadow = '0 4px 12px rgba(0,0,0,0.45)';
        el.style.cursor = 'pointer';
        el.style.color = '#EDECE3';
        el.style.fontSize = '11px';
        el.style.fontWeight = '500';
        el.style.whiteSpace = 'nowrap';

        const dot = document.createElement('span');
        dot.style.width = '8px';
        dot.style.height = '8px';
        dot.style.borderRadius = '9999px';
        dot.style.background = color;
        dot.style.flexShrink = '0';

        const lbl = document.createElement('span');
        lbl.textContent = `${loc.name.split('/')[0]} ${rain != null ? `${rain.toFixed(0)}mm` : ''}`;

        el.appendChild(dot);
        if (loc.isFeatured || selected) {
          el.appendChild(lbl);
        }

        el.addEventListener('click', () => onSelectLocation(loc.id));

        const popup = new maplibregl.Popup({ offset: 14 }).setHTML(`
          <div style="font-size:12px;min-width:215px;line-height:1.45;">
            <div style="font-size:10px;color:#BBD0A8;font-weight:600;">${loc.code} · ${loc.district}</div>
            <div style="font-size:14px;font-weight:700;margin:2px 0;">${loc.name}</div>
            <div style="font-size:11px;color:#A0AA9C;margin-bottom:6px;">${loc.lat.toFixed(4)}°N, ${loc.lon.toFixed(4)}°E</div>
            <div style="background:#141A14;padding:6px 8px;border-radius:6px;border:1px solid rgba(160,170,156,0.16);">
              <div>${isMlReplay ? 'ML Predicted' : '24h Forecast'}: <b>${rain != null ? `${rain.toFixed(1)} mm` : 'Unavailable'}</b></div>
              ${isMlReplay ? `<div>IMD Observed: <b style="color:#C7B795;">${obs != null ? `${obs.toFixed(1)} mm` : 'N/A'}</b></div>` : ''}
              ${isMlReplay && loc.mlHeavyScore != null ? `<div>XGBoost Score: <b>${loc.mlHeavyScore.toFixed(4)}</b></div>` : ''}
            </div>
          </div>
        `);

        markersRef.current.push(
          new maplibregl.Marker({ element: el }).setLngLat([loc.lon, loc.lat]).setPopup(popup).addTo(map),
        );
      });
    }
  }, [filtered, selectedLocationId, contextMode, historicalSource, timeStepIndex, multiplier, showStations, showRivers, showGwl, riverStations, gwlStations, onSelectLocation]);

  const handleReset = () => {
    setDistrictFilter('ALL');
    setSearchQuery('');
    setTilted3D(false);
    mapRef.current?.flyTo({ center: ODISHA_CENTER, zoom: 6.5, pitch: 0, duration: 700 });
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-4 z-50 flex flex-col rounded-xl surface-matte overflow-hidden shadow-2xl'
          : 'relative flex flex-col h-full w-full rounded-xl surface-matte overflow-hidden'
      }
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#141A14] border-b border-[#A0AA9C]/14">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#A0AA9C] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search station or district..."
              className="h-7 w-40 rounded-lg bg-[#19221A] border border-[#A0AA9C]/18 pl-8 pr-6 text-xs text-[#EDECE3] placeholder:text-[#A0AA9C]/60 focus:outline-none focus:border-[#819A73]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#A0AA9C] hover:text-[#EDECE3]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <select
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            className="h-7 rounded-lg bg-[#19221A] border border-[#A0AA9C]/18 px-2 text-xs text-[#EDECE3]"
          >
            {districts.map((d) => (
              <option key={d} value={d}>
                {d === 'ALL' ? 'All Districts' : d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {/* Real Satellite / Street / Dark Switcher */}
          <div className="p-0.5 rounded-md bg-[#101310] border border-[#A0AA9C]/15 flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setBasemap('satellite')}
              className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 cursor-pointer ${
                basemap === 'satellite' ? 'bg-[#29382B] text-[#BBD0A8]' : 'text-[#A0AA9C]'
              }`}
            >
              <Satellite className="w-3 h-3" /> Satellite
            </button>
            <button
              type="button"
              onClick={() => setBasemap('street')}
              className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                basemap === 'street' ? 'bg-[#29382B] text-[#BBD0A8]' : 'text-[#A0AA9C]'
              }`}
            >
              Map
            </button>
            <button
              type="button"
              onClick={() => setBasemap('dark')}
              className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                basemap === 'dark' ? 'bg-[#29382B] text-[#BBD0A8]' : 'text-[#A0AA9C]'
              }`}
            >
              Dark
            </button>
          </div>

          <button
            type="button"
            onClick={() => setTilted3D((v) => !v)}
            className={`px-2 py-1 rounded-md cursor-pointer text-[11px] ${
              tilted3D ? 'bg-[#29382B] text-[#BBD0A8]' : 'bg-[#19221A] text-[#A0AA9C]'
            }`}
          >
            3D Tilt
          </button>

          <button
            type="button"
            onClick={() => setShowStations((v) => !v)}
            className={`px-2 py-1 rounded-md cursor-pointer text-[11px] ${
              showStations ? 'bg-[#29382B] text-[#BBD0A8]' : 'bg-[#19221A] text-[#A0AA9C]'
            }`}
          >
            Stations ({filtered.length})
          </button>
          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            className={`px-2 py-1 rounded-md cursor-pointer text-[11px] ${
              showGrid ? 'bg-[#29382B] text-[#BBD0A8]' : 'bg-[#19221A] text-[#A0AA9C]'
            }`}
          >
            IMD Grid
          </button>
          <button
            type="button"
            onClick={() => setShowRivers((v) => !v)}
            className={`px-2 py-1 rounded-md cursor-pointer text-[11px] ${
              showRivers ? 'bg-[#29382B] text-[#BBD0A8]' : 'bg-[#19221A] text-[#A0AA9C]'
            }`}
          >
            Rivers ({riverStations.length})
          </button>
          <button
            type="button"
            onClick={() => setShowGwl((v) => !v)}
            className={`px-2 py-1 rounded-md cursor-pointer text-[11px] ${
              showGwl ? 'bg-[#29382B] text-[#C7B795]' : 'bg-[#19221A] text-[#A0AA9C]'
            }`}
          >
            GWL ({gwlStations.length})
          </button>
          {onSwitchTo3D && (
            <button
              type="button"
              onClick={onSwitchTo3D}
              title="Switch to 3D Terrain Model"
              className="px-2 py-1 rounded-md bg-[#19221A] border border-[#A0AA9C]/15 text-[#A0AA9C] hover:text-[#EDECE3] text-[11px] flex items-center gap-1 cursor-pointer"
            >
              <Compass className="w-3 h-3" /> 3D Model
            </button>
          )}
          <button
            type="button"
            onClick={handleReset}
            title="Reset Odisha map view"
            className="p-1.5 rounded-md bg-[#19221A] border border-[#A0AA9C]/15 text-[#A0AA9C] hover:text-[#EDECE3] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            title="Toggle fullscreen"
            className="p-1.5 rounded-md bg-[#19221A] border border-[#A0AA9C]/15 text-[#A0AA9C] hover:text-[#EDECE3] cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* MapLibre Canvas */}
      <div className="relative flex-1 min-h-[420px]">
        <div ref={containerRef} className="h-full w-full" />

        {/* Obsidian Forest Legend */}
        <div className="absolute bottom-3.5 left-3.5 z-10 px-3.5 py-2 rounded-lg bg-[#141A14]/92 border border-[#A0AA9C]/15 flex items-center gap-3 text-[11px]">
          <span className="text-[#A0AA9C] font-medium">24h Rainfall</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#819A73]" /> Light</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#C7B795]" /> Moderate</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#C88D55]" /> Heavy ≥64.5</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#B85A4A]" /> Very Heavy</span>
        </div>
      </div>
    </div>
  );
};
