import React, { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import { api } from '../../services/api';
import { MonitoringLocation, ScenarioParams } from '../../types/hydromet';
import { computeBasinSummary } from '../../utils/hydrometCalculations';

interface Props {
  locations: MonitoringLocation[];
  scenario: ScenarioParams;
  onChangeScenario: (next: ScenarioParams) => void;
  timeStepIndex: number;
  onReturnToOverview: () => void;
}

export const ScenarioSimulatorView: React.FC<Props> = ({
  locations,
  scenario,
  onChangeScenario,
  timeStepIndex,
  onReturnToOverview,
}) => {
  const [rainMm, setRainMm] = useState(95);
  const [antecedentMm, setAntecedentMm] = useState(40);
  const [simResult, setSimResult] = useState<any>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .simulate({
          rainfall_mm: rainMm,
          hand_m: scenario.includeTerrain ? scenario.handM : null,
          slope_deg: scenario.includeTerrain ? scenario.slopeDeg : null,
          impervious_fraction: scenario.includeTerrain ? scenario.imperviousFraction : null,
          antecedent_mm: antecedentMm,
          soil_moisture_fraction:
            scenario.soilSaturationOverride != null ? scenario.soilSaturationOverride / 100 : null,
        })
        .then(setSimResult);
    }, 60);
    return () => clearTimeout(t);
  }, [rainMm, antecedentMm, scenario]);

  const scenarioSummary = computeBasinSummary(locations, timeStepIndex, scenario.rainfallMultiplier);
  const r = simResult?.result;
  const primaryIdx = r?.decision_support_index ?? r?.rainfall_hazard_index;

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Controls Panel (Stitch Layout) */}
        <div className="lg:col-span-2 surface-matte rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-editorial text-2xl text-[#EDECE3]">
                Hypothetical Scenario Parameters
              </h2>
              <p className="text-xs text-[#A0AA9C] mt-1">
                Does not alter historical records, ML metrics, or live forecasts. Heuristic indices only, never hydraulic flood probability.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setRainMm(95);
                setAntecedentMm(40);
                onChangeScenario({
                  rainfallMultiplier: 1.0,
                  soilSaturationOverride: null,
                  handM: 3.5,
                  slopeDeg: 4.0,
                  imperviousFraction: 0.55,
                  includeTerrain: true,
                });
              }}
              className="px-3 py-1.5 rounded-lg bg-[#29382B] hover:bg-[#344637] text-[#EDECE3] text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#BBD0A8]" />
              <span>Reset</span>
            </button>
          </div>

          <div className="space-y-4 pt-2 text-xs">
            <div>
              <div className="flex justify-between mb-1.5">
                <span className="text-[#A0AA9C]">Hypothetical 24h Rainfall Stress Test (mm)</span>
                <span className="tech-num text-[#EDECE3] font-semibold">{rainMm} mm ({simResult?.rainfall_category || '—'})</span>
              </div>
              <input
                type="range"
                min={0}
                max={300}
                step={5}
                value={rainMm}
                onChange={(e) => setRainMm(Number(e.target.value))}
                className="w-full accent-[#819A73] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1.5">
                <span className="text-[#A0AA9C]">3D Map Rainfall Multiplier (on Open-Meteo Feed)</span>
                <span className="tech-num text-[#EDECE3] font-semibold">
                  {scenario.rainfallMultiplier.toFixed(2)}× ({Math.round(scenario.rainfallMultiplier * 100)}%)
                </span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.8}
                step={0.05}
                value={scenario.rainfallMultiplier}
                onChange={(e) =>
                  onChangeScenario({ ...scenario, rainfallMultiplier: Number(e.target.value) })
                }
                className="w-full accent-[#819A73] cursor-pointer"
              />
            </div>

            <div className="pt-2 border-t border-[#A0AA9C]/12">
              <label className="flex items-center gap-2 cursor-pointer text-[#EDECE3]">
                <input
                  type="checkbox"
                  checked={scenario.includeTerrain}
                  onChange={(e) => onChangeScenario({ ...scenario, includeTerrain: e.target.checked })}
                  className="accent-[#819A73]"
                />
                Include hypothetical terrain inputs (HAND, slope, impervious fraction)
              </label>
            </div>

            {scenario.includeTerrain && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg bg-[#141A14] border border-[#A0AA9C]/12 p-4">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-[#A0AA9C]">HAND (m)</span>
                    <span className="tech-num text-[#BBD0A8]">{(scenario.handM ?? 3.5).toFixed(1)} m</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    step={0.5}
                    value={scenario.handM ?? 3.5}
                    onChange={(e) => onChangeScenario({ ...scenario, handM: Number(e.target.value) })}
                    className="w-full accent-[#819A73] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-[#A0AA9C]">Slope (°)</span>
                    <span className="tech-num text-[#BBD0A8]">{(scenario.slopeDeg ?? 4.0).toFixed(1)}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={30}
                    step={0.5}
                    value={scenario.slopeDeg ?? 4.0}
                    onChange={(e) => onChangeScenario({ ...scenario, slopeDeg: Number(e.target.value) })}
                    className="w-full accent-[#819A73] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-[#A0AA9C]">Impervious</span>
                    <span className="tech-num text-[#BBD0A8]">{Math.round((scenario.imperviousFraction ?? 0.55) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={scenario.imperviousFraction ?? 0.55}
                    onChange={(e) =>
                      onChangeScenario({ ...scenario, imperviousFraction: Number(e.target.value) })
                    }
                    className="w-full accent-[#819A73] cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Summary Output Card (Stitch Layout) */}
        <div className="surface-matte rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div>
            <span className="text-xs font-medium text-[#C88D55] flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Hypothetical Projection
            </span>
            <h3 className="font-editorial text-2xl text-[#EDECE3] mt-2">
              Decision-Support Indices
            </h3>
          </div>

          <div className="space-y-3.5 text-xs border-t border-[#A0AA9C]/12 pt-4">
            <div className="flex justify-between">
              <span className="text-[#A0AA9C]">Rainfall Hazard Index</span>
              <span className="tech-num text-[#EDECE3] font-semibold">
                {r?.rainfall_hazard_index != null ? `${r.rainfall_hazard_index.toFixed(1)} / 100` : 'N/A'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A0AA9C]">Terrain Susceptibility</span>
              <span className="tech-num text-[#BBD0A8] font-semibold">
                {r?.terrain_susceptibility_index != null ? `${r.terrain_susceptibility_index.toFixed(1)} / 100` : 'Unavailable'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A0AA9C]">Combined Decision Index</span>
              <span className="tech-num text-[#C88D55] font-semibold">
                {primaryIdx != null ? `${Number(primaryIdx).toFixed(1)} / 100 (${simResult?.risk_tier})` : 'N/A'}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#A0AA9C]/10">
              <span className="text-[#A0AA9C]">Scaled NWP Peak (Map)</span>
              <span className="tech-num text-[#EDECE3] font-semibold">
                {scenarioSummary.peakRainfallMm !== null
                  ? `${scenarioSummary.peakRainfallMm.toFixed(1)} mm (${scenarioSummary.peakLocation?.name})`
                  : 'Unavailable'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A0AA9C]">Stations ≥ 64.5 mm (Scaled)</span>
              <span className="tech-num text-[#BBD0A8] font-semibold">
                {scenarioSummary.reportingCount > 0
                  ? `${scenarioSummary.heavyCount} of ${scenarioSummary.reportingCount}`
                  : 'Unavailable'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onReturnToOverview}
            className="w-full py-2.5 rounded-lg bg-[#BBD0A8] hover:bg-[#cde0bc] text-[#101310] text-xs font-semibold cursor-pointer transition-colors"
          >
            View Scenario on Satellite Map
          </button>
        </div>
      </div>

      {/* Sensitivity Curve & Implemented Mathematical Formula */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Rainfall Sensitivity Sweep (0–250 mm)</h3>
          <p className="text-xs text-[#A0AA9C] mb-3">Computed dynamically via /api/simulate</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={simResult?.sensitivity_curve || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#29382B" />
                <XAxis dataKey="rainfall_mm" tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <YAxis domain={[0, 100]} tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#141A14', borderColor: '#29382B', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine x={64.5} stroke="#C88D55" strokeDasharray="3 3" />
                <Line type="monotone" dataKey="rainfall_hazard_index" name="Rainfall Hazard" stroke="#819A73" strokeWidth={2} />
                {scenario.includeTerrain && (
                  <Line type="monotone" dataKey="decision_support_index" name="Decision-Support Index" stroke="#C7B795" strokeWidth={2} />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-matte rounded-xl p-5 space-y-3">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Implemented Mathematical Formulas</h3>
          <p className="text-xs text-[#A0AA9C]">Executed directly in Python backend (src/flood_risk.py)</p>
          <div className="space-y-2 pt-1">
            {Object.entries(simResult?.formulas || {}).map(([k, v]: [string, any]) => (
              <div key={k} className="rounded-lg bg-[#141A14] border border-[#A0AA9C]/12 px-3 py-2 text-xs">
                <div className="tech-num text-[#BBD0A8]">{k}</div>
                <div className="tech-num text-[#A0AA9C] text-[11px] mt-0.5">{v}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
