import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertCircle } from 'lucide-react';
import { api } from '../../services/api';

export const ModelPerformanceView: React.FC = () => {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api.getModelMetrics().then(setData);
  }, []);

  if (!data) {
    return <div className="p-8 text-center text-xs text-[#A0AA9C]">Loading persisted supervised model evaluation...</div>;
  }

  const m = data.metrics;
  const cls = m.classification;
  const reg = m.regression;
  const cm = cls.test.confusion_matrix;
  const topFeatures = (data.feature_importances || []).slice(0, 8);
  const maxImp = Math.max(0.01, ...topFeatures.map((f: any) => f.xgb_importance));

  const partData = Object.entries(m.partitions).map(([name, info]: [string, any]) => ({
    partition: name,
    rows: info.rows,
    positive: info.positive,
    start: info.start,
    end: info.end,
  }));

  const regCandidates = Object.entries(reg.validation_candidates).map(([model, vals]: [string, any]) => ({
    model,
    mae: Number(vals.mae.toFixed(2)),
    rmse: Number(vals.rmse.toFixed(2)),
  }));

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Top Stitch Dual-Card Layout matching r2-model-perf.png */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="surface-matte rounded-xl p-6 space-y-5">
          <div>
            <span className="text-xs text-[#819A73] flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              Supervised Learning Validation
            </span>
            <h2 className="font-editorial text-2xl text-[#EDECE3] mt-1.5">
              {cls.selected} Classifier &amp; {reg.selected} Regressor
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-3 border-t border-[#A0AA9C]/12">
            <div>
              <div className="text-xs text-[#A0AA9C]">Holdout Test MAE</div>
              <div className="tech-num text-xl font-semibold text-[#BBD0A8] mt-0.5">
                {reg.test.mae.toFixed(2)} mm
              </div>
            </div>
            <div>
              <div className="text-xs text-[#A0AA9C]">Median Baseline MAE</div>
              <div className="tech-num text-xl font-semibold text-[#C7B795] mt-0.5">
                {reg.dummy_median_test.mae.toFixed(2)} mm
              </div>
            </div>
            <div>
              <div className="text-xs text-[#A0AA9C]">Holdout ROC-AUC</div>
              <div className="tech-num text-lg font-semibold text-[#EDECE3] mt-0.5">
                {cls.test.roc_auc != null ? cls.test.roc_auc.toFixed(3) : 'N/A'}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#A0AA9C]">Test Heavy Recall</div>
              <div className="tech-num text-lg font-semibold text-[#C88D55] mt-0.5">
                {(cls.test.recall * 100).toFixed(0)}% (TP={cm.tp}/1)
              </div>
            </div>
          </div>

          <p className="text-xs text-[#A0AA9C] leading-relaxed pt-3 border-t border-[#A0AA9C]/12">
            Trained on 2,827 authentic NWDP-to-IMD records (Jan–Jun 2025), validated on 780 rows (Jul–Aug 2025), and tested on 1,136 isolated holdout rows (Sep–Dec 2025). Classifier missed the sole heavy-rain test event (141.61 mm at Kelo_1); regression MAE does not outperform constant baselines.
          </p>
        </div>

        {/* Exact Stitch Progress-Bar Feature Importance Panel */}
        <div className="lg:col-span-2 surface-matte rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="font-editorial text-2xl text-[#EDECE3]">
              Key Atmospheric &amp; Geographic Predictors
            </h3>
            <p className="text-xs text-[#A0AA9C] mt-1">
              Genuine split-gain importances extracted from persisted XGBClassifier across 4,759 IMD &amp; NWDP weather records (2025)
            </p>
          </div>
          <div className="space-y-3.5 pt-2">
            {topFeatures.map((f: any) => {
              const pct = Math.round((f.xgb_importance / maxImp) * 100);
              return (
                <div key={f.feature} className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#EDECE3]">{f.feature}</span>
                    <span className="tech-num text-[#A0AA9C]">
                      {(f.xgb_importance * 100).toFixed(1)}% · Ridge β={f.ridge_std_coef.toFixed(2)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#141A14] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#819A73]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scientific Limitation Banner */}
      <div className="rounded-xl bg-[#141A14] border border-[#C88D55]/30 p-4 flex items-start gap-3 text-xs text-[#C7B795]">
        <AlertCircle className="w-4 h-4 shrink-0 text-[#C88D55] mt-0.5" />
        <div>
          <strong>Known Scientific Limitations:</strong> Single-year 2025 target coverage with only 1 positive heavy-rain event (≥64.5 mm) in the Sep–Dec test split; uncalibrated classification scores; pressure and historical rainfall lags excluded because overlapping pressure and trustworthy interval rainfall histories were unavailable.
        </div>
      </div>

      {/* Confusion Matrix + Purged Splits + Validation Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="surface-matte rounded-xl p-5 space-y-4">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Holdout Confusion Matrix</h3>
          <p className="text-xs text-[#A0AA9C]">Decision threshold {cls.test.threshold.toFixed(4)} (selected on validation F1)</p>
          <div className="grid grid-cols-2 gap-2.5 text-center text-xs">
            <div className="rounded-lg bg-[#141A14] border border-[#819A73]/30 p-3">
              <div className="text-[#A0AA9C]">TN</div>
              <div className="tech-num text-2xl font-semibold text-[#819A73] mt-1">{cm.tn}</div>
            </div>
            <div className="rounded-lg bg-[#141A14] border border-[#C7B795]/30 p-3">
              <div className="text-[#A0AA9C]">FP</div>
              <div className="tech-num text-2xl font-semibold text-[#C7B795] mt-1">{cm.fp}</div>
            </div>
            <div className="rounded-lg bg-[#141A14] border border-[#B85A4A]/40 p-3">
              <div className="text-[#A0AA9C]">FN (Missed)</div>
              <div className="tech-num text-2xl font-semibold text-[#B85A4A] mt-1">{cm.fn}</div>
            </div>
            <div className="rounded-lg bg-[#141A14] border border-[#BBD0A8]/30 p-3">
              <div className="text-[#A0AA9C]">TP</div>
              <div className="tech-num text-2xl font-semibold text-[#BBD0A8] mt-1">{cm.tp}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs text-[#A0AA9C] pt-1">
            <div>PR-AUC: <span className="tech-num text-[#EDECE3]">{cls.test.average_precision?.toFixed(4)}</span></div>
            <div>Brier: <span className="tech-num text-[#EDECE3]">{cls.test.brier.toFixed(5)}</span></div>
          </div>
        </div>

        <div className="surface-matte rounded-xl p-5 space-y-3">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Purged Chronological Splits</h3>
          <p className="text-xs text-[#A0AA9C]">16 boundary-crossing windows purged to eliminate leakage</p>
          <div className="space-y-2.5 pt-1">
            {partData.map((p) => (
              <div key={p.partition} className="rounded-lg bg-[#141A14] border border-[#A0AA9C]/12 p-3 text-xs">
                <div className="flex justify-between font-medium">
                  <span className="uppercase text-[#BBD0A8]">{p.partition}</span>
                  <span className="tech-num text-[#C7B795]">{p.positive} heavy events</span>
                </div>
                <div className="flex justify-between text-[#A0AA9C] mt-1">
                  <span className="tech-num">{p.start} → {p.end}</span>
                  <span className="tech-num text-[#EDECE3]">{p.rows.toLocaleString()} rows</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Validation Regressors (MAE / RMSE)</h3>
          <p className="text-xs text-[#A0AA9C] mb-2">Baselines shown alongside learned models</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={regCandidates}>
                <CartesianGrid strokeDasharray="3 3" stroke="#29382B" />
                <XAxis dataKey="model" tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <YAxis tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#141A14', borderColor: '#29382B', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="mae" name="MAE (mm)" fill="#819A73" radius={[3, 3, 0, 0]} />
                <Bar dataKey="rmse" name="RMSE (mm)" fill="#C7B795" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Diagnostic Curves Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Holdout ROC Curve</h3>
          <p className="text-xs text-[#A0AA9C] mb-2">ROC-AUC = {cls.test.roc_auc?.toFixed(3)}</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.roc_curve}>
                <CartesianGrid strokeDasharray="3 3" stroke="#29382B" />
                <XAxis dataKey="fpr" type="number" domain={[0, 1]} tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <YAxis domain={[0, 1]} tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#141A14', borderColor: '#29382B', fontSize: 12 }} />
                <Line type="stepAfter" dataKey="tpr" name="TPR" stroke="#BBD0A8" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Residual Distribution</h3>
          <p className="text-xs text-[#A0AA9C] mb-2">Predicted − Observed (mm) across 1,136 rows</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.residual_histogram}>
                <CartesianGrid strokeDasharray="3 3" stroke="#29382B" />
                <XAxis dataKey="bin_mid" tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <YAxis tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#141A14', borderColor: '#29382B', fontSize: 12 }} />
                <ReferenceLine x={0} stroke="#C7B795" />
                <Bar dataKey="count" name="Rows" fill="#819A73" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-matte rounded-xl p-5">
          <h3 className="font-editorial text-xl text-[#EDECE3]">Actual vs Predicted Scatter</h3>
          <p className="text-xs text-[#A0AA9C] mb-2">Shows linear regression compression on extreme peaks</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" stroke="#29382B" />
                <XAxis type="number" dataKey="target_mm" name="Observed (mm)" tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <YAxis type="number" dataKey="predicted_mm" name="Predicted (mm)" tick={{ fill: '#A0AA9C', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#141A14', borderColor: '#29382B', fontSize: 12 }} />
                <Scatter name="Test" data={data.test_scatter} fill="#BBD0A8" fillOpacity={0.65} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
