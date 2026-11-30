"""Uncalibrated, transparent decision support — never flood probability/depth."""
import math

def _finite(value):return value is not None and math.isfinite(float(value))
def _clip(v):return min(1.,max(0.,v))

def assess(rainfall_mm=None,hand_m=None,slope_deg=None,impervious_fraction=None,antecedent_mm=None,soil_moisture_fraction=None):
    vals={'rainfall_mm':rainfall_mm,'hand_m':hand_m,'slope_deg':slope_deg,'impervious_fraction':impervious_fraction,'antecedent_mm':antecedent_mm,'soil_moisture_fraction':soil_moisture_fraction}
    for k,v in vals.items():
        if v is not None and not _finite(v): vals[k]=None
        elif v is not None and (float(v)<0 or (k in ('impervious_fraction','soil_moisture_fraction') and float(v)>1) or (k=='slope_deg' and float(v)>90)):raise ValueError(f'Invalid {k}')
    r,h,s,i,a,m=(None if vals[k] is None else float(vals[k]) for k in vals)
    hazard=100*_clip(r/150) if r is not None else None
    # Illustrative normalizations: no absolute elevation, no rain probability duplication.
    factors={'hand_m':None if h is None else _clip(1-h/10),'slope_deg':None if s is None else _clip(1-s/10),'impervious_fraction':i}
    weights={'hand_m':.5,'slope_deg':.25,'impervious_fraction':.25}
    missing=[k for k,v in factors.items() if v is None]
    susceptibility=None if missing else 100*sum(weights[k]*factors[k] for k in weights)
    # Antecedent and soil moisture are context only; no unjustified imputation or double counting.
    combined=None if hazard is None or susceptibility is None else .65*hazard+.35*susceptibility
    return {'rainfall_hazard_index':hazard,'terrain_susceptibility_index':susceptibility,'decision_support_index':combined,'missing_terrain':missing,'antecedent_mm':a,'soil_moisture_fraction':m,'calibrated':False,'inundation_prediction':False}
