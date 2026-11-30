import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CloudRain,
  Map as MapIcon,
  Mountain,
  Pause,
  Play,
  RotateCcw,
  Waves,
} from 'lucide-react';
import {
  ForecastContextMode,
  LayerVisibility,
  MonitoringLocation,
  ProjectionMode,
} from '../types/hydromet';
import { getLocationRainfallAtStep } from '../utils/hydrometCalculations';

interface GeoTerrainCanvasProps {
  locations: MonitoringLocation[];
  selectedLocationId: string;
  onSelectLocation: (id: string) => void;
  projection: ProjectionMode;
  onChangeProjection: (mode: ProjectionMode) => void;
  layers: LayerVisibility;
  onToggleLayer: (layer: keyof LayerVisibility) => void;
  timeStepIndex: number;
  onChangeTimeStep: (idx: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  multiplier: number;
  contextMode: ForecastContextMode;
}

interface ProjectedAnchor {
  id: string;
  rawX: number;
  rawY: number;
  x: number;
  y: number;
  visible: boolean;
}

function getNaturalSeverityHex(mm: number | null): string {
  if (mm === null || !Number.isFinite(mm)) return '#A0AA9C';
  if (mm >= 140) return '#B85A4A';
  if (mm >= 85) return '#C88D55';
  if (mm >= 55) return '#C7B795';
  return '#819A73';
}

// =========================================================================
// DETERMINISTIC MULTI-OCTAVE NOISE & PHOTOREALISTIC ODISHA DEM
// =========================================================================
function hash2d(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2d(ix, iz);
  const b = hash2d(ix + 1, iz);
  const c = hash2d(ix, iz + 1);
  const d = hash2d(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return sum;
}

function ridgedFbm(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise(x * freq, z * freq) * 2 - 1);
    sum += amp * n * n;
    freq *= 2.12;
    amp *= 0.5;
  }
  return sum;
}

function coastXAt(z: number): number {
  return 16.5 - z * 0.45 + Math.sin(z * 0.24) * 1.25 + (fbm(z * 0.35, 3.1, 2) - 0.5) * 0.9;
}

function mahanadiZAt(x: number): number {
  return -3.8 + (x + 15) * 0.22 + Math.sin(x * 0.18) * 0.75;
}

// Sculpted Odisha DEM: Eastern Ghats, Simlipal massif, Kandhamal plateau, Mahanadi river gorge & Bay of Bengal shelf
function terrainHeightAt(x: number, z: number): number {
  const coastX = coastXAt(z);
  if (x > coastX) {
    const off = x - coastX;
    const shelf = -0.14 - Math.min(0.95, off * 0.085);
    return shelf - fbm(x * 0.3, z * 0.3, 2) * 0.06;
  }

  const riverZ = mahanadiZAt(x);
  const distToRiver = Math.abs(z - riverZ);
  const valleyFactor = Math.min(1, Math.pow(distToRiver / 5.2, 1.25));

  // Macro physiographic provinces of Odisha
  const koraputGhats = Math.exp(-((x + 11.5) ** 2 + (z - 11.2) ** 2) / 86) * 4.35;
  const nwUplands = Math.exp(-((x + 12.2) ** 2 + (z + 10.6) ** 2) / 95) * 2.65;
  const simlipalMassif = Math.exp(-((x - 3.2) ** 2 + (z + 10.2) ** 2) / 60) * 2.55;
  const kandhamalPlateau = Math.exp(-((x + 7.2) ** 2 + (z - 2.4) ** 2) / 52) * 2.25;
  const keonjharHighlands = Math.exp(-((x - 1.8) ** 2 + (z + 6.5) ** 2) / 48) * 1.45;

  // Chilika lagoon basin depression
  const chilikaDist = Math.hypot((x - 10.8) / 2.6, (z - 10.6) / 1.8);
  const chilikaCarve = chilikaDist < 1.3 ? Math.max(0, 1 - chilikaDist / 1.3) * 0.28 : 0;

  const inlandGrad = Math.max(0, (coastX - x) * 0.042) * (0.3 + 0.7 * valleyFactor);
  const macroHeight =
    (koraputGhats + nwUplands + simlipalMassif + kandhamalPlateau + keonjharHighlands) *
    (0.32 + 0.68 * valleyFactor);

  // Ridged mountain spurs & eroded river gullies
  const ridgeMask = Math.min(1, macroHeight / 1.6);
  const ridges = (ridgedFbm(x * 0.24 + 4.1, z * 0.24 - 2.3, 4) - 0.35) * (0.45 + 1.35 * ridgeMask);
  const microFolds = (fbm(x * 0.65, z * 0.65, 3) - 0.5) * 0.34 * (0.25 + 0.75 * valleyFactor);

  const coastalTaper = Math.min(1, Math.max(0, (coastX - x) / 2.2));
  const raw = 0.09 + (inlandGrad + macroHeight + ridges + microFolds) * coastalTaper - chilikaCarve;
  return Math.max(0.04, raw);
}

// Photorealistic coupled satellite albedo, normal, and roughness maps
function createPhotorealisticTerrainMaps(terrainW: number, terrainH: number): {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 768;
  const h = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const albedoCtx = albedoCanvas.getContext('2d')!;
  const albedoImg = albedoCtx.createImageData(w, h);

  const nw = 512;
  const nh = 340;
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = nw;
  normalCanvas.height = nh;
  const normalCtx = normalCanvas.getContext('2d')!;
  const normalImg = normalCtx.createImageData(nw, nh);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = nw;
  roughCanvas.height = nh;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(nw, nh);

  // Sample grid for height & micro-relief
  const heights = new Float32Array(w * h);
  for (let py = 0; py < h; py++) {
    const wz = ((py / (h - 1)) - 0.5) * terrainH;
    for (let px = 0; px < w; px++) {
      const wx = ((px / (w - 1)) - 0.5) * terrainW;
      const baseH = terrainHeightAt(wx, wz);
      const fine = (fbm(wx * 2.1, wz * 2.1, 3) - 0.5) * 0.16;
      heights[py * w + px] = baseH + (baseH > 0.05 ? fine : 0);
    }
  }

  // Sun direction normalized for baked micro-hillshade + ambient occlusion
  const sunDir = new THREE.Vector3(-0.68, 0.58, 0.44).normalize();

  for (let py = 0; py < h; py++) {
    const wz = ((py / (h - 1)) - 0.5) * terrainH;
    const pyUp = Math.max(0, py - 1);
    const pyDn = Math.min(h - 1, py + 1);
    for (let px = 0; px < w; px++) {
      const wx = ((px / (w - 1)) - 0.5) * terrainW;
      const pxLt = Math.max(0, px - 1);
      const pxRt = Math.min(w - 1, px + 1);

      const idx = py * w + px;
      const elev = heights[idx];
      const dx = (heights[py * w + pxRt] - heights[py * w + pxLt]) * 7.2;
      const dz = (heights[pyDn * w + px] - heights[pyUp * w + px]) * 7.2;
      const slope = Math.min(1, Math.hypot(dx, dz) * 0.55);

      // Hillshade lighting + valley ambient occlusion
      const nx = -dx;
      const ny = 1.0;
      const nz = -dz;
      const len = Math.hypot(nx, ny, nz) || 1;
      const ndotl = Math.max(0.22, (nx * sunDir.x + ny * sunDir.y + nz * sunDir.z) / len);
      const hillshade = 0.72 + ndotl * 0.44;

      const riverDist = Math.abs(wz - mahanadiZAt(wx));
      const coastX = coastXAt(wz);
      const coastDist = coastX - wx;

      const canopyNoise = fbm(wx * 1.45 + 7.2, wz * 1.45 - 3.8, 3);
      const strataNoise = ridgedFbm(wx * 2.6, wz * 2.6, 2);

      let r = 34;
      let g = 50;
      let b = 34;

      if (elev < 0) {
        // Bay of Bengal bathymetric coastal shelf
        const depth = Math.min(1, Math.abs(elev) / 0.85);
        const shoal = Math.exp(-Math.abs(wx - coastX) / 2.0);
        r = 18 + (1 - depth) * 18 + shoal * 14;
        g = 34 + (1 - depth) * 28 + shoal * 16;
        b = 33 + (1 - depth) * 22 + shoal * 11;
      } else if (coastDist < 0.55 && elev < 0.25) {
        // Coastal barrier sandbar & tidal fringe
        const t = Math.max(0, coastDist / 0.55);
        r = 110 * (1 - t) + 52 * t;
        g = 104 * (1 - t) + 64 * t;
        b = 80 * (1 - t) + 46 * t;
      } else {
        // Alluvial delta plains -> tropical deciduous forest -> Eastern Ghats rocky gneiss ridges
        const alluvialMask = Math.exp(-riverDist / 3.4) * Math.max(0, 1 - elev / 1.4);
        const forestMask = Math.min(1, Math.max(0, (elev - 0.16) / 1.45)) * (0.65 + 0.35 * canopyNoise);
        const rockMask = Math.min(1, Math.max(0, (slope - 0.36) * 1.7 + (elev - 2.35) * 0.42));

        // Base fertile alluvial olive-green
        r = 52 + canopyNoise * 16 + alluvialMask * 14;
        g = 69 + canopyNoise * 18 + alluvialMask * 12;
        b = 46 + canopyNoise * 9;

        // Dense Eastern Ghats & Simlipal forest canopy mottling
        const fr = 31 + canopyNoise * 15;
        const fg = 49 + canopyNoise * 21;
        const fb = 32 + canopyNoise * 10;
        r = r * (1 - forestMask * 0.72) + fr * (forestMask * 0.72);
        g = g * (1 - forestMask * 0.72) + fg * (forestMask * 0.72);
        b = b * (1 - forestMask * 0.72) + fb * (forestMask * 0.72);

        // Exposed laterite / gneiss escarpments and peak stone
        const rr = 114 + strataNoise * 32;
        const rg = 107 + strataNoise * 27;
        const rb = 85 + strataNoise * 20;
        r = r * (1 - rockMask * 0.78) + rr * (rockMask * 0.78);
        g = g * (1 - rockMask * 0.78) + rg * (rockMask * 0.78);
        b = b * (1 - rockMask * 0.78) + rb * (rockMask * 0.78);

        // Subtle moisture darkening right next to riverbanks
        if (riverDist < 0.9) {
          const damp = 1 - (1 - riverDist / 0.9) * 0.22;
          r *= damp;
          g *= damp;
          b *= damp;
        }
      }

      const shade = elev < 0 ? 1.0 : hillshade;
      const p4 = idx * 4;
      albedoImg.data[p4] = Math.max(0, Math.min(255, Math.round(r * shade)));
      albedoImg.data[p4 + 1] = Math.max(0, Math.min(255, Math.round(g * shade)));
      albedoImg.data[p4 + 2] = Math.max(0, Math.min(255, Math.round(b * shade)));
      albedoImg.data[p4 + 3] = 255;
    }
  }
  albedoCtx.putImageData(albedoImg, 0, 0);

  // Tangent-space normal & roughness maps
  for (let py = 0; py < nh; py++) {
    const wz = ((py / (nh - 1)) - 0.5) * terrainH;
    for (let px = 0; px < nw; px++) {
      const wx = ((px / (nw - 1)) - 0.5) * terrainW;
      const elev = terrainHeightAt(wx, wz);

      let tnx = 0;
      let tny = 0;
      let tnz = 1;
      let rough = 215;

      if (elev < 0) {
        // Subtle ocean ripple normal & smooth specular roughness
        const eps = 0.12;
        const hL = fbm((wx - eps) * 3.8, wz * 3.8, 2) * 0.08;
        const hR = fbm((wx + eps) * 3.8, wz * 3.8, 2) * 0.08;
        const hU = fbm(wx * 3.8, (wz - eps) * 3.8, 2) * 0.08;
        const hD = fbm(wx * 3.8, (wz + eps) * 3.8, 2) * 0.08;
        tnx = (hL - hR) * 3.5;
        tny = (hU - hD) * 3.5;
        tnz = 1;
        rough = 72;
      } else {
        const eps = 0.09;
        const mL =
          ridgedFbm((wx - eps) * 1.9, wz * 1.9, 3) * 0.35 +
          fbm((wx - eps) * 4.5, wz * 4.5, 2) * 0.14;
        const mR =
          ridgedFbm((wx + eps) * 1.9, wz * 1.9, 3) * 0.35 +
          fbm((wx + eps) * 4.5, wz * 4.5, 2) * 0.14;
        const mU =
          ridgedFbm(wx * 1.9, (wz - eps) * 1.9, 3) * 0.35 +
          fbm(wx * 4.5, (wz - eps) * 4.5, 2) * 0.14;
        const mD =
          ridgedFbm(wx * 1.9, (wz + eps) * 1.9, 3) * 0.35 +
          fbm(wx * 4.5, (wz + eps) * 4.5, 2) * 0.14;
        tnx = (mL - mR) * 2.2;
        tny = (mU - mD) * 2.2;
        tnz = 1;
        const riverDist = Math.abs(wz - mahanadiZAt(wx));
        const canopyRough = 185 + fbm(wx * 2.2, wz * 2.2, 2) * 55;
        rough = riverDist < 1.2 ? Math.max(130, canopyRough - 45) : canopyRough;
      }

      const len = Math.hypot(tnx, tny, tnz) || 1;
      const p4 = (py * nw + px) * 4;
      normalImg.data[p4] = Math.round(((tnx / len) * 0.5 + 0.5) * 255);
      normalImg.data[p4 + 1] = Math.round(((tny / len) * 0.5 + 0.5) * 255);
      normalImg.data[p4 + 2] = Math.round(((tnz / len) * 0.5 + 0.5) * 255);
      normalImg.data[p4 + 3] = 255;

      const rv = Math.max(0, Math.min(255, Math.round(rough)));
      roughImg.data[p4] = rv;
      roughImg.data[p4 + 1] = rv;
      roughImg.data[p4 + 2] = rv;
      roughImg.data[p4 + 3] = 255;
    }
  }
  normalCtx.putImageData(normalImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.ClampToEdgeWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;

  return { albedoMap, normalMap, roughnessMap };
}

// Soft radial Gaussian mist texture for organic rainfall contours
function createSoftRadialTexture(hexColor: string, maxAlpha: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = new THREE.Color(hexColor);
    const r = Math.round(c.r * 255);
    const g = Math.round(c.g * 255);
    const b = Math.round(c.b * 255);
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      2,
      size / 2,
      size / 2,
      size / 2,
    );
    grad.addColorStop(0, `rgba(${r},${g},${b},${maxAlpha})`);
    grad.addColorStop(0.5, `rgba(${r},${g},${b},${(maxAlpha * 0.42).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Non-overlapping 2D label layout solver
interface LabelBox {
  id: string;
  rawX: number;
  rawY: number;
  x: number;
  y: number;
  halfW: number;
  halfH: number;
  priority: number;
  visible: boolean;
}

function resolveLabelOverlaps(
  items: LabelBox[],
  w: number,
  h: number,
): Record<string, ProjectedAnchor> {
  const minX = 78;
  const maxX = Math.max(minX + 20, w - 78);
  const minY = 76;
  const maxY = Math.max(minY + 20, h - 58);

  const active = items
    .filter((it) => it.visible)
    .sort((a, b) => b.priority - a.priority);

  // Clamp initial anchors within safe interior frame
  active.forEach((it) => {
    it.x = Math.max(minX, Math.min(maxX, it.x));
    it.y = Math.max(minY, Math.min(maxY, it.y));
  });

  // Iterative pairwise repulsion so higher-priority pills stay anchored and lower-priority pills step cleanly aside
  for (let pass = 0; pass < 10; pass++) {
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const reqX = a.halfW + b.halfW + 8;
        const reqY = a.halfH + b.halfH + 6;
        const overlapX = reqX - Math.abs(dx);
        const overlapY = reqY - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          // Prefer clean vertical separation unless horizontal is clearly tighter
          if (overlapY <= overlapX * 1.15) {
            const signY = dy >= 0 ? 1 : -1;
            b.y += signY * (overlapY * 0.72 + 1.5);
            a.y -= signY * overlapY * 0.28;
          } else {
            const signX = dx >= 0 ? 1 : -1;
            b.x += signX * (overlapX * 0.72 + 1.5);
            a.x -= signX * overlapX * 0.28;
          }
          a.x = Math.max(minX, Math.min(maxX, a.x));
          a.y = Math.max(minY, Math.min(maxY, a.y));
          b.x = Math.max(minX, Math.min(maxX, b.x));
          b.y = Math.max(minY, Math.min(maxY, b.y));
        }
      }
    }
  }

  const out: Record<string, ProjectedAnchor> = {};
  items.forEach((it) => {
    out[it.id] = {
      id: it.id,
      rawX: it.rawX,
      rawY: it.rawY,
      x: it.x,
      y: it.y,
      visible: it.visible,
    };
  });
  return out;
}

const _projVec = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();

const DEFAULT_3D_POS = new THREE.Vector3(-4.5, 34.5, 39.0);
const DEFAULT_TARGET = new THREE.Vector3(0.5, 0.35, 1.0);
const DEFAULT_PLAN_POS = new THREE.Vector3(0.5, 56.0, 0.08);

export const GeoTerrainCanvas: React.FC<GeoTerrainCanvasProps> = ({
  locations,
  selectedLocationId,
  onSelectLocation,
  projection,
  onChangeProjection,
  layers,
  onToggleLayer,
  timeStepIndex,
  onChangeTimeStep,
  isPlaying,
  onTogglePlay,
  multiplier,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [anchorsMap, setAnchorsMap] = useState<Record<string, ProjectedAnchor>>({});

  const locationsRef = useRef(locations);
  locationsRef.current = locations;
  const selectedIdRef = useRef(selectedLocationId);
  selectedIdRef.current = selectedLocationId;
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const timeStepRef = useRef(timeStepIndex);
  timeStepRef.current = timeStepIndex;
  const multiplierRef = useRef(multiplier);
  multiplierRef.current = multiplier;
  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;
  const projectionRef = useRef(projection);
  projectionRef.current = projection;
  const isInitialSelectionMount = useRef(true);

  const cameraTransitionRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: DEFAULT_3D_POS.clone(),
    target: DEFAULT_TARGET.clone(),
  });

  const sceneRefs = useRef<{
    requestRender?: () => void;
    updateDynamicData?: () => void;
  }>({});

  // Smooth transition when toggling 3D / Plan projection
  useEffect(() => {
    if (projection === '3d') {
      cameraTransitionRef.current = {
        active: true,
        pos: DEFAULT_3D_POS.clone(),
        target: DEFAULT_TARGET.clone(),
      };
    } else {
      cameraTransitionRef.current = {
        active: true,
        pos: DEFAULT_PLAN_POS.clone(),
        target: DEFAULT_TARGET.clone(),
      };
    }
    sceneRefs.current.requestRender?.();
  }, [projection]);

  // Subtle, premium camera glide when selecting a district/station
  useEffect(() => {
    if (isInitialSelectionMount.current) {
      isInitialSelectionMount.current = false;
      return;
    }
    const loc = locationsRef.current.find((l) => l.id === selectedLocationId);
    if (!loc) return;
    const [wx, wz] = loc.worldPos;
    if (projectionRef.current === '3d') {
      cameraTransitionRef.current = {
        active: true,
        pos: new THREE.Vector3(
          DEFAULT_3D_POS.x + wx * 0.24,
          DEFAULT_3D_POS.y - 1.2,
          DEFAULT_3D_POS.z + wz * 0.18,
        ),
        target: new THREE.Vector3(wx * 0.34, 0.45, wz * 0.34),
      };
    } else {
      cameraTransitionRef.current = {
        active: true,
        pos: new THREE.Vector3(wx * 0.25, DEFAULT_PLAN_POS.y, wz * 0.25 + 0.08),
        target: new THREE.Vector3(wx * 0.25, 0.35, wz * 0.25),
      };
    }
    sceneRefs.current.requestRender?.();
  }, [selectedLocationId]);

  useEffect(() => {
    sceneRefs.current.updateDynamicData?.();
    sceneRefs.current.requestRender?.();
  }, [locations, selectedLocationId, layers, timeStepIndex, multiplier]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const handleContextLost = (e: Event) => e.preventDefault();
    const handleContextRestored = () => requestRender();
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight, false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101310);
    scene.fog = new THREE.FogExp2(0x101310, 0.0052);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      240,
    );
    camera.position.copy(DEFAULT_3D_POS);

    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(DEFAULT_TARGET);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.maxPolarAngle = Math.PI * 0.44;
    controls.minPolarAngle = 0.02;
    controls.minDistance = 16;
    controls.maxDistance = 76;
    controls.screenSpacePanning = true;
    controls.addEventListener('start', () => {
      cameraTransitionRef.current.active = false;
    });

    // Cinematic 3-point warm/cool environmental lighting rig
    const hemiLight = new THREE.HemisphereLight(0xc9d7c5, 0x161e16, 0.92);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffe6bd, 2.35);
    sunLight.position.set(-34, 24, 18);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.left = -34;
    sunLight.shadow.camera.right = 34;
    sunLight.shadow.camera.top = 24;
    sunLight.shadow.camera.bottom = -24;
    sunLight.shadow.camera.near = 4;
    sunLight.shadow.camera.far = 96;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0xc7b795, 0.65);
    rimLight.position.set(28, 14, -22);
    scene.add(rimLight);

    // =========================================================================
    // 1. PHOTOREALISTIC ODISHA SATELLITE TERRAIN & BATHYMETRY
    // =========================================================================
    const terrainW = 60;
    const terrainH = 40;
    const segX = 192;
    const segZ = 128;
    const terrainGeo = new THREE.PlaneGeometry(terrainW, terrainH, segX, segZ);
    terrainGeo.rotateX(-Math.PI / 2);

    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    const baseHeights = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const h = terrainHeightAt(vx, vz);
      baseHeights[i] = h;
      posAttr.setY(i, h);
    }
    terrainGeo.computeVertexNormals();

    const { albedoMap, normalMap, roughnessMap } = createPhotorealisticTerrainMaps(
      terrainW,
      terrainH,
    );
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    albedoMap.anisotropy = maxAniso;
    normalMap.anisotropy = maxAniso;
    roughnessMap.anisotropy = maxAniso;

    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: albedoMap,
      normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 0.65,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = !isSoftwareGl;
    terrainMesh.castShadow = !isSoftwareGl;
    scene.add(terrainMesh);

    // Specular Bay of Bengal ocean surface sheet
    const oceanGeo = new THREE.PlaneGeometry(terrainW, terrainH, 1, 1);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a3533,
      roughness: 0.16,
      metalness: 0.06,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    });
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.position.y = -0.04;
    scene.add(oceanMesh);

    // Architectural Plinth Slab Base
    const plinthBase = new THREE.Mesh(
      new THREE.BoxGeometry(terrainW, 1.8, terrainH),
      new THREE.MeshStandardMaterial({
        color: 0x151b15,
        roughness: 0.9,
        metalness: 0.06,
      }),
    );
    plinthBase.position.y = -1.16;
    scene.add(plinthBase);

    // Subtle Shoreline Contour
    const coastPts: THREE.Vector3[] = [];
    for (let z = -19.5; z <= 19.5; z += 0.35) {
      coastPts.push(new THREE.Vector3(coastXAt(z), 0.06, z));
    }
    const coastLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(coastPts),
      new THREE.LineBasicMaterial({
        color: 0x9eb48f,
        transparent: true,
        opacity: 0.36,
      }),
    );
    scene.add(coastLine);

    // =========================================================================
    // 2. DISTRICT BOUNDARIES
    // =========================================================================
    const districtGroup = new THREE.Group();
    const districtPolygons: Array<[number, number][]> = [
      [[-18, -14], [-9, -15], [-6, -8], [-12, -5], [-19, -8]],
      [[-12, -5], [-6, -8], [-1, -5], [-3, 1], [-12, 2]],
      [[-1, -15], [10, -16], [16, -11], [11, -5], [0, -7]],
      [[4, -2], [14, -3], [17, 2], [11, 5], [3, 3]],
      [[11, 5], [17, 2], [18, 8], [12, 13], [7, 9]],
      [[-16, 6], [-7, 5], [-4, 14], [-14, 16], [-19, 11]],
    ];
    const districtMat = new THREE.LineBasicMaterial({
      color: 0xd5dac8,
      transparent: true,
      opacity: 0.24,
    });
    const districtLineRefs: Array<{ poly: [number, number][]; line: THREE.Line }> = [];
    districtPolygons.forEach((poly) => {
      const pts = [...poly, poly[0]].map(
        ([px, pz]) => new THREE.Vector3(px, terrainHeightAt(px, pz) + 0.12, pz),
      );
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        districtMat,
      );
      districtGroup.add(line);
      districtLineRefs.push({ poly, line });
    });
    scene.add(districtGroup);

    // =========================================================================
    // 3. RIVER SYSTEMS (Densely Sampled Above Relief)
    // =========================================================================
    const riverGroup = new THREE.Group();
    scene.add(riverGroup);

    const riverMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b605b,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 0.8,
      clearcoatRoughness: 0.16,
    });

    const riverDefs: Array<{ coords: [number, number][]; radius: number }> = [
      {
        coords: [
          [-23, -6.0],
          [-18, -5.2],
          [-12.5, -4.5],
          [-6, -2.5],
          [1, -0.5],
          [8.5, 1.2],
          [14.2, 2.2],
          [17.8, 2.8],
        ],
        radius: 0.2,
      },
      { coords: [[8.5, 1.2], [12.5, 2.8], [15.5, 4.8], [17.0, 6.0]], radius: 0.11 },
      { coords: [[8.5, 1.2], [12.0, 0.3], [15.5, 0.4], [18.4, 0.5]], radius: 0.1 },
      {
        coords: [[-8, -14.0], [-2.5, -10.5], [3.5, -5.8], [10.2, -2.8], [15.5, 0.4], [18.8, 0.2]],
        radius: 0.13,
      },
      { coords: [[1.5, -14.0], [5.5, -10.4], [10.8, -6.5], [15.5, -3.5], [18.5, -2.6]], radius: 0.1 },
      { coords: [[-5.5, 7.6], [-1.0, 9.2], [4.2, 10.8], [9.8, 12.2]], radius: 0.09 },
    ];

    const riverMeshes: Array<{ curve2d: THREE.SplineCurve; radius: number; mesh: THREE.Mesh }> = [];
    riverDefs.forEach((def) => {
      const curve2d = new THREE.SplineCurve(
        def.coords.map(([x, z]) => new THREE.Vector2(x, z)),
      );
      const sampled2d = curve2d.getPoints(56);
      const pts3d = sampled2d.map(
        (p) => new THREE.Vector3(p.x, Math.max(0.08, terrainHeightAt(p.x, p.y) + 0.13), p.y),
      );
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts3d), 64, def.radius, 8, false);
      const mesh = new THREE.Mesh(geo, riverMat);
      riverGroup.add(mesh);
      riverMeshes.push({ curve2d, radius: def.radius, mesh });
    });

    // Hirakud Reservoir & Dam Architecture
    const hirakudGroup = new THREE.Group();
    const resGeo = new THREE.CircleGeometry(2.35, 36);
    resGeo.rotateX(-Math.PI / 2);
    resGeo.scale(1.35, 1, 0.65);
    hirakudGroup.add(new THREE.Mesh(resGeo, riverMat));

    const damMat = new THREE.MeshStandardMaterial({
      color: 0xc7b795,
      roughness: 0.45,
      metalness: 0.28,
    });
    const damWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 2.2), damMat);
    damWall.position.set(1.25, 0.16, 0);
    damWall.rotation.y = -0.22;
    damWall.castShadow = !isSoftwareGl;
    hirakudGroup.add(damWall);

    const damCrest = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.08, 2.3),
      new THREE.MeshStandardMaterial({ color: 0xedece3, roughness: 0.32, metalness: 0.35 }),
    );
    damCrest.position.set(1.25, 0.34, 0);
    damCrest.rotation.y = -0.22;
    hirakudGroup.add(damCrest);
    riverGroup.add(hirakudGroup);

    // Chilika Lagoon
    const chilikaShape = new THREE.Shape();
    chilikaShape.moveTo(0, 0);
    chilikaShape.bezierCurveTo(-1.4, 0.8, -1.2, 2.2, 0.2, 2.4);
    chilikaShape.bezierCurveTo(1.6, 2.1, 2.1, 0.9, 1.3, 0.1);
    chilikaShape.bezierCurveTo(0.8, -0.4, 0.3, -0.3, 0, 0);
    const chilikaGeo = new THREE.ShapeGeometry(chilikaShape);
    chilikaGeo.rotateX(-Math.PI / 2);
    const chilikaMesh = new THREE.Mesh(chilikaGeo, riverMat);
    riverGroup.add(chilikaMesh);

    // =========================================================================
    // 4. DYNAMIC RAINFALL WASH DECALS (Driven strictly by station rainfall mm)
    // =========================================================================
    const rainfallContourGroup = new THREE.Group();
    const contourTextures: Record<'Critical' | 'High' | 'Moderate' | 'Low', THREE.CanvasTexture> = {
      Critical: createSoftRadialTexture('#B85A4A', 0.34),
      High: createSoftRadialTexture('#C88D55', 0.28),
      Moderate: createSoftRadialTexture('#C7B795', 0.22),
      Low: createSoftRadialTexture('#819A73', 0.16),
    };
    const contourMeshes = new Map<string, THREE.Mesh>();
    const contourPlaneGeo = new THREE.PlaneGeometry(18, 18);
    contourPlaneGeo.rotateX(-Math.PI / 2);

    locationsRef.current.forEach((loc) => {
      if (!loc.isFeatured) return;
      const mat = new THREE.MeshBasicMaterial({
        map: contourTextures.Low,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(contourPlaneGeo, mat);
      mesh.position.set(loc.worldPos[0], 0.4, loc.worldPos[1]);
      rainfallContourGroup.add(mesh);
      contourMeshes.set(loc.id, mesh);
    });
    scene.add(rainfallContourGroup);

    // =========================================================================
    // 5. ARCHITECTURAL LOCATION MARKERS
    // =========================================================================
    const markerGroups = new Map<
      string,
      {
        group: THREE.Group;
        shaft: THREE.Mesh;
        crown: THREE.Mesh;
        ring: THREE.Mesh;
        hitMesh: THREE.Mesh;
        baseY: number;
      }
    >();
    const hitTargets: THREE.Object3D[] = [];

    const plinthGeo = new THREE.CylinderGeometry(0.45, 0.56, 0.14, 24);
    plinthGeo.translate(0, 0.07, 0);
    const shaftGeo = new THREE.CylinderGeometry(0.08, 0.13, 1, 16);
    shaftGeo.translate(0, 0.5, 0);
    const crownGeo = new THREE.SphereGeometry(0.36, 20, 16);
    const ringGeo = new THREE.RingGeometry(0.68, 0.9, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const hitGeo = new THREE.CylinderGeometry(1.3, 1.3, 1, 10);
    hitGeo.translate(0, 0.5, 0);

    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x1c251d,
      roughness: 0.7,
      metalness: 0.2,
    });
    const shaftMat = new THREE.MeshStandardMaterial({
      color: 0xc7b795,
      roughness: 0.3,
      metalness: 0.65,
    });

    locationsRef.current.forEach((loc) => {
      if (!loc.isFeatured) return;
      const [wx, wz] = loc.worldPos;
      const baseY = Math.max(0.12, terrainHeightAt(wx, wz));

      const g = new THREE.Group();
      g.position.set(wx, baseY, wz);

      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.castShadow = !isSoftwareGl;
      g.add(plinth);

      const shaft = new THREE.Mesh(shaftGeo, shaftMat);
      shaft.castShadow = !isSoftwareGl;
      g.add(shaft);

      const crownMat = new THREE.MeshStandardMaterial({
        color: 0x819a73,
        roughness: 0.26,
        metalness: 0.28,
      });
      const crown = new THREE.Mesh(crownGeo, crownMat);
      crown.castShadow = !isSoftwareGl;
      g.add(crown);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xbbd0a8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.05;
      g.add(ring);

      const hitMesh = new THREE.Mesh(
        hitGeo,
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitMesh.layers.set(1);
      hitMesh.userData.locationId = loc.id;
      g.add(hitMesh);
      hitTargets.push(hitMesh);

      scene.add(g);
      markerGroups.set(loc.id, {
        group: g,
        shaft,
        crown,
        ring,
        hitMesh,
        baseY,
      });
    });

    const updateDynamicData = () => {
      const curLayers = layersRef.current;
      const curSelected = selectedIdRef.current;
      const tIdx = timeStepRef.current;
      const mult = multiplierRef.current;

      riverGroup.visible = curLayers.rivers;
      districtGroup.visible = curLayers.districts;
      rainfallContourGroup.visible = curLayers.rainfallContours;

      const reliefScale = curLayers.terrainRelief ? 1.28 : 0.62;
      for (let i = 0; i < posAttr.count; i++) {
        const bh = baseHeights[i];
        posAttr.setY(i, bh > 0 ? bh * reliefScale : bh);
      }
      posAttr.needsUpdate = true;
      terrainGeo.computeVertexNormals();

      riverMeshes.forEach(({ curve2d, radius, mesh }) => {
        const sampled2d = curve2d.getPoints(56);
        const pts3d = sampled2d.map((p) => {
          const rh = terrainHeightAt(p.x, p.y);
          const y = Math.max(0.08, (rh > 0 ? rh * reliefScale : rh) + 0.13);
          return new THREE.Vector3(p.x, y, p.y);
        });
        const newGeo = new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(pts3d),
          64,
          radius,
          8,
          false,
        );
        mesh.geometry.dispose();
        mesh.geometry = newGeo;
      });

      const hRaw = terrainHeightAt(-12.5, -4.5);
      hirakudGroup.position.set(
        -12.5,
        (hRaw > 0 ? hRaw * reliefScale : hRaw) + 0.11,
        -4.5,
      );

      const cRaw = terrainHeightAt(10.8, 10.2);
      chilikaMesh.position.set(
        10.6,
        (cRaw > 0 ? cRaw * reliefScale : cRaw) + 0.11,
        10.6,
      );

      districtLineRefs.forEach(({ poly, line }) => {
        const pts = [...poly, poly[0]].map(([px, pz]) => {
          const h = terrainHeightAt(px, pz);
          return new THREE.Vector3(px, (h > 0 ? h * reliefScale : h) + 0.11, pz);
        });
        line.geometry.dispose();
        line.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      });

      locationsRef.current.forEach((loc, idx) => {
        const entry = markerGroups.get(loc.id);
        if (!entry) return;
        const rainMm = getLocationRainfallAtStep(loc, tIdx, mult);
        const pinHeight =
          rainMm === null ? 0.72 : Math.max(0.85, Math.min(4.6, 0.85 + (rainMm / 170) * 3.4));
        const [wx, wz] = loc.worldPos;
        const rawH = terrainHeightAt(wx, wz);
        const groundY = Math.max(0.12, rawH > 0 ? rawH * reliefScale : rawH);
        entry.baseY = groundY;
        entry.group.position.y = groundY;

        entry.shaft.scale.set(1, pinHeight, 1);
        entry.crown.position.y = pinHeight + 0.18;
        const isSelected = loc.id === curSelected;
        entry.crown.scale.setScalar(isSelected ? 1.28 : 1.0);
        entry.ring.visible = isSelected;
        entry.hitMesh.scale.set(1.2, pinHeight + 1.2, 1.2);

        const colHex = getNaturalSeverityHex(rainMm);
        (entry.crown.material as THREE.MeshStandardMaterial).color.set(colHex);

        // Update dynamic soft rainfall wash only when rainfall > 1.5 mm
        const washMesh = contourMeshes.get(loc.id);
        if (washMesh) {
          const washMat = washMesh.material as THREE.MeshBasicMaterial;
          if (rainMm === null || rainMm < 1.5) {
            washMat.opacity = 0;
          } else {
            const tier =
              rainMm >= 140
                ? 'Critical'
                : rainMm >= 85
                ? 'High'
                : rainMm >= 55
                ? 'Moderate'
                : 'Low';
            washMat.map = contourTextures[tier];
            washMat.opacity = Math.min(0.95, 0.35 + (rainMm / 160) * 0.6);
            const scale = 0.7 + Math.min(1.1, rainMm / 120) * 0.65;
            washMesh.scale.set(scale, 1, scale);
            washMesh.position.set(wx, groundY + 0.36 + idx * 0.01, wz);
          }
        }
      });
    };

    sceneRefs.current.updateDynamicData = updateDynamicData;
    updateDynamicData();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // =========================================================================
    // 6. WORLD-TO-SCREEN ANCHOR PROJECTION WITH COLLISION AVOIDANCE
    // =========================================================================
    const staticAnchors: Array<{ id: string; pos: [number, number, number]; halfW: number; halfH: number }> = [
      { id: 'chilika', pos: [11.2, terrainHeightAt(11.2, 11.4) + 0.3, 11.4], halfW: 42, halfH: 10 },
      { id: 'bay', pos: [21.0, 0.1, 10.5], halfW: 64, halfH: 12 },
      { id: 'mahanadi', pos: [0.2, terrainHeightAt(0.2, -0.8) + 0.55, -0.8], halfW: 52, halfH: 10 },
    ];

    let lastSync = 0;
    const syncAnchors = (force = false) => {
      const now = performance.now();
      if (!force && now - lastSync < 35) return;
      lastSync = now;

      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;

      const tIdx = timeStepRef.current;
      const mult = multiplierRef.current;
      const curSel = selectedIdRef.current;
      const labelBoxes: LabelBox[] = [];

      locationsRef.current.forEach((loc) => {
        if (!loc.isFeatured) return;
        const entry = markerGroups.get(loc.id);
        const baseY = entry ? entry.baseY : 0.2;
        const rainMm = getLocationRainfallAtStep(loc, tIdx, mult);
        const pinHeight =
          rainMm === null ? 0.72 : Math.max(0.85, Math.min(4.6, 0.85 + (rainMm / 170) * 3.4));

        _projVec
          .set(loc.worldPos[0], baseY + pinHeight + 0.42, loc.worldPos[1])
          .project(camera);
        const rawX = ((_projVec.x + 1) / 2) * w;
        const rawY = (-(_projVec.y - 1) / 2) * h;
        const isSel = loc.id === curSel;

        labelBoxes.push({
          id: loc.id,
          rawX,
          rawY,
          x: rawX,
          y: rawY - 22,
          halfW: 66,
          halfH: 15,
          priority: isSel ? 1000 : 100 + (rainMm ?? 0),
          visible: _projVec.z < 1 && rawX > -20 && rawX < w + 20 && rawY > 10 && rawY < h + 10,
        });
      });

      staticAnchors.forEach((anc) => {
        _projVec.set(anc.pos[0], anc.pos[1], anc.pos[2]).project(camera);
        const sx = ((_projVec.x + 1) / 2) * w;
        const sy = (-(_projVec.y - 1) / 2) * h;
        labelBoxes.push({
          id: anc.id,
          rawX: sx,
          rawY: sy,
          x: sx,
          y: sy,
          halfW: anc.halfW,
          halfH: anc.halfH,
          priority: 10,
          visible: _projVec.z < 1 && sx > 24 && sx < w - 24 && sy > 24 && sy < h - 24,
        });
      });

      setAnchorsMap(resolveLabelOverlaps(labelBoxes, w, h));
    };

    // =========================================================================
    // 7. RAYCASTING
    // =========================================================================
    let pointerDownPos = { x: 0, y: 0 };
    let lastHoverTs = 0;

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 6) {
        return;
      }
      const rect = canvas.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.layers.set(1);
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        const lid = hits[0].object.userData.locationId as string;
        if (lid) onSelectRef.current(lid);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverTs < 80) return;
      lastHoverTs = now;
      const rect = canvas.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.layers.set(1);
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(hitTargets, false);
      canvas.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointermove', onPointerMove);

    // =========================================================================
    // 8. ON-DEMAND RENDER LOOP WITH SMOOTH EXPONENTIAL DAMPING
    // =========================================================================
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastFrameTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state =
          sync && gl.getSyncParameter
            ? gl.getSyncParameter(sync, gl.SYNC_STATUS)
            : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
        lastFrameTime = now;

        let needsMoreFrames = false;
        if (cameraTransitionRef.current.active) {
          _targetCamPos.copy(cameraTransitionRef.current.pos);
          _targetLookAt.copy(cameraTransitionRef.current.target);
          const lambda = 4.2;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, lambda, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, lambda, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, lambda, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLookAt.x, lambda, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLookAt.y, lambda, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLookAt.z, lambda, dt);

          if (
            camera.position.distanceTo(_targetCamPos) < 0.08 &&
            controls.target.distanceTo(_targetLookAt) < 0.08
          ) {
            cameraTransitionRef.current.active = false;
          } else {
            needsMoreFrames = true;
          }
        }

        const controlsChanged = controls.update();
        if (controlsChanged && !isSoftwareGl) {
          needsMoreFrames = true;
        }

        renderer.render(scene, camera);
        syncAnchors(true);

        const done = () => {
          renderBusy = false;
          if ((renderDirty || needsMoreFrames) && !disposed) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    sceneRefs.current.requestRender = requestRender;
    controls.addEventListener('change', requestRender);
    requestRender();

    const resizeObserver = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      requestRender();
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      albedoMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      Object.values(contourTextures).forEach((t) => t.dispose());
      contourPlaneGeo.dispose();
      terrainGeo.dispose();
      terrainMat.dispose();
      oceanGeo.dispose();
      oceanMat.dispose();
      plinthGeo.dispose();
      shaftGeo.dispose();
      crownGeo.dispose();
      ringGeo.dispose();
      hitGeo.dispose();
      plinthMat.dispose();
      shaftMat.dispose();
      riverMat.dispose();
      districtMat.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  const handleResetView = () => {
    onChangeProjection('3d');
    cameraTransitionRef.current = {
      active: true,
      pos: DEFAULT_3D_POS.clone(),
      target: DEFAULT_TARGET.clone(),
    };
    sceneRefs.current.requestRender?.();
  };

  const timeLabels = [
    '-24h',
    '-18h',
    '-12h',
    '-6h',
    'Current',
    '+6h',
    '+12h',
    '+18h',
    '+24h',
    '+36h',
    '+48h',
  ];

  return (
    <div
      className="relative w-full h-full rounded-xl overflow-hidden bg-[#101310] border border-[#A0AA9C]/15 select-none"
      data-testid="odisha-3d-terrain"
    >
      {!webglFailed ? (
        <div ref={mountRef} className="w-full h-full relative" />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-sm text-[#A0AA9C]">
          Interactive 3D landscape requires WebGL support.
        </div>
      )}

      {/* Subtle SVG Leader Stems for Displaced Collision-Free Labels */}
      <svg
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none z-10"
      >
        {locations
          .filter((l) => l.isFeatured)
          .map((loc) => {
            const p = anchorsMap[loc.id];
            if (!p?.visible) return null;
            const dist = Math.hypot(p.x - p.rawX, p.y - p.rawY);
            if (dist < 10) return null;
            return (
              <line
                key={`stem-${loc.id}`}
                x1={p.rawX}
                y1={p.rawY}
                x2={p.x}
                y2={p.y + 10}
                stroke={loc.id === selectedLocationId ? '#BBD0A8' : '#A0AA9C'}
                strokeOpacity={loc.id === selectedLocationId ? 0.6 : 0.32}
                strokeWidth="1"
              />
            );
          })}
      </svg>

      {/* Clean Collision-Free Projected Editorial Labels */}
      <div className="absolute inset-0 pointer-events-none z-10">
        {anchorsMap['bay']?.visible && (
          <div
            style={{
              left: `${anchorsMap['bay'].x}px`,
              top: `${anchorsMap['bay'].y}px`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 font-editorial italic text-[17px] tracking-wide text-[#A0AA9C]/70 whitespace-nowrap"
          >
            Bay of Bengal
          </div>
        )}

        {layers.rivers && anchorsMap['mahanadi']?.visible && (
          <div
            style={{
              left: `${anchorsMap['mahanadi'].x}px`,
              top: `${anchorsMap['mahanadi'].y}px`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-[11px] font-medium tracking-wide text-[#BBD0A8]/85 whitespace-nowrap"
          >
            Mahanadi River
          </div>
        )}

        {layers.rivers && anchorsMap['chilika']?.visible && (
          <div
            style={{
              left: `${anchorsMap['chilika'].x}px`,
              top: `${anchorsMap['chilika'].y}px`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-[11px] font-medium text-[#A0AA9C]/85 whitespace-nowrap"
          >
            Chilika Lake
          </div>
        )}

        {locations
          .filter((l) => l.isFeatured)
          .map((loc) => {
            const p = anchorsMap[loc.id];
            if (!p?.visible) return null;
            const rainMm = getLocationRainfallAtStep(loc, timeStepIndex, multiplier);
            const isSelected = loc.id === selectedLocationId;
            return (
              <button
                key={loc.id}
                type="button"
                onClick={() => onSelectLocation(loc.id)}
                style={{
                  left: `${p.x}px`,
                  top: `${p.y}px`,
                }}
                className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                  isSelected
                    ? 'bg-[#19221A]/95 border border-[#BBD0A8]/55 text-[#EDECE3] shadow-lg'
                    : 'bg-[#141A14]/88 border border-[#A0AA9C]/20 text-[#A0AA9C] hover:text-[#EDECE3] hover:border-[#A0AA9C]/45'
                }`}
              >
                <span className="text-[11.5px] font-medium">{loc.name}</span>
                <span
                  className="tech-num text-[11px]"
                  style={{ color: getNaturalSeverityHex(rainMm) }}
                >
                  {rainMm === null ? '--' : `${rainMm.toFixed(0)} mm`}
                </span>
              </button>
            );
          })}
      </div>

      {/* Top-Left Subtle Map Controls */}
      <div className="absolute top-3.5 left-3.5 right-3.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
          <div className="p-1 rounded-lg bg-[#141A14]/92 border border-[#A0AA9C]/15 flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onChangeProjection('3d')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                projection === '3d'
                  ? 'bg-[#29382B] text-[#EDECE3]'
                  : 'text-[#A0AA9C] hover:text-[#EDECE3]'
              }`}
            >
              Elevated 3D
            </button>
            <button
              type="button"
              onClick={() => onChangeProjection('plan')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                projection === 'plan'
                  ? 'bg-[#29382B] text-[#EDECE3]'
                  : 'text-[#A0AA9C] hover:text-[#EDECE3]'
              }`}
            >
              Plan View
            </button>
          </div>

          <div className="p-1 rounded-lg bg-[#141A14]/92 border border-[#A0AA9C]/15 flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onToggleLayer('rivers')}
              className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                layers.rivers
                  ? 'bg-[#29382B] text-[#BBD0A8]'
                  : 'text-[#A0AA9C] hover:text-[#EDECE3]'
              }`}
            >
              <Waves className="w-3.5 h-3.5" />
              <span>Rivers</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleLayer('terrainRelief')}
              className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                layers.terrainRelief
                  ? 'bg-[#29382B] text-[#BBD0A8]'
                  : 'text-[#A0AA9C] hover:text-[#EDECE3]'
              }`}
            >
              <Mountain className="w-3.5 h-3.5" />
              <span>Relief</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleLayer('rainfallContours')}
              className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                layers.rainfallContours
                  ? 'bg-[#29382B] text-[#BBD0A8]'
                  : 'text-[#A0AA9C] hover:text-[#EDECE3]'
              }`}
            >
              <CloudRain className="w-3.5 h-3.5" />
              <span>Rainfall</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleLayer('districts')}
              className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                layers.districts
                  ? 'bg-[#29382B] text-[#BBD0A8]'
                  : 'text-[#A0AA9C] hover:text-[#EDECE3]'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Districts</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetView}
            aria-label="Reset map view"
            className="p-2 rounded-lg bg-[#141A14]/92 border border-[#A0AA9C]/15 text-[#A0AA9C] hover:text-[#EDECE3] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom-Left Quiet Rainfall Legend */}
      <div className="absolute bottom-3.5 left-3.5 z-20 px-3.5 py-2 rounded-lg bg-[#141A14]/92 border border-[#A0AA9C]/15 flex items-center gap-3.5 text-[11px]">
        <span className="text-[#A0AA9C] font-medium">24h Rainfall</span>
        <div className="flex items-center gap-3 text-[#EDECE3]">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#819A73]" />
            Light
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#C7B795]" />
            Moderate
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#C88D55]" />
            Heavy
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#B85A4A]" />
            Extreme
          </span>
        </div>
      </div>

      {/* Bottom-Right Subtle Time Scrubber */}
      <div className="absolute bottom-3.5 right-3.5 z-20 px-3.5 py-2 rounded-lg bg-[#141A14]/92 border border-[#A0AA9C]/15 flex items-center gap-3">
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pause time progression' : 'Play time progression'}
          className="text-[#EDECE3] hover:text-[#BBD0A8] transition-colors cursor-pointer"
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#A0AA9C] tabular-nums">-24h</span>
          <input
            type="range"
            min={0}
            max={10}
            step={1}
            value={timeStepIndex}
            onChange={(e) => onChangeTimeStep(Number(e.target.value))}
            aria-label="Forecast timeline scrubber"
            className="w-28 accent-[#819A73] cursor-pointer h-1"
          />
          <span className="text-[11px] text-[#A0AA9C] tabular-nums">+48h</span>
        </div>
        <span className="text-[#A0AA9C]/40 text-xs">|</span>
        <span className="text-xs font-medium text-[#EDECE3] tabular-nums min-w-[48px] text-right">
          {timeLabels[timeStepIndex]}
        </span>
      </div>
    </div>
  );
};
