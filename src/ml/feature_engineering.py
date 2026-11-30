"""Exact calendar lags, masked by recorded historical availability."""
import numpy as np
import pandas as pd
from src.ingestion.validation import CORE, OPTIONAL, DAY

THRESHOLD=64.5

def features(observations, issues):
    # issues: location_id, latitude, longitude, issue_time (timezone-aware)
    out=issues[['location_id','latitude','longitude','issue_time']].copy().reset_index(drop=True)
    out['issue_time']=pd.to_datetime(out.issue_time,utc=True)
    obs=observations.copy()
    coord=obs[['location_id','latitude','longitude']].drop_duplicates()
    check=out.merge(coord,on='location_id',suffixes=('','_obs'),how='left')
    if ((check.latitude-check.latitude_obs).abs()>1e-5).any() or ((check.longitude-check.longitude_obs).abs()>1e-5).any(): raise ValueError('Observation and target coordinates differ')
    columns=CORE+[c for c in OPTIONAL if c in obs]
    for lag in range(1,8):
        # lag 1 is period ending at issue; lag 2 is one day older.
        query=out[['location_id','issue_time']].assign(period_end_utc=out.issue_time-(lag-1)*DAY)
        joined=query.merge(obs[['location_id','period_end_utc','available_at_utc']+columns],on=['location_id','period_end_utc'],how='left',validate='many_to_one',sort=False)
        valid=joined.available_at_utc.notna() & (joined.available_at_utc<=joined.issue_time)
        out[f'rain_lag_{lag}d']=joined.rainfall_mm.where(valid).to_numpy()
        if lag<=3:
            for c in columns[1:]:
                v=joined[c].where(valid).to_numpy()
                if c=='wind_direction_deg':
                    out[f'wind_sin_lag{lag}']=np.sin(np.deg2rad(v));out[f'wind_cos_lag{lag}']=np.cos(np.deg2rad(v))
                else: out[f'{c}_lag{lag}']=v
    for n in (3,7):
        a=out[[f'rain_lag_{i}d' for i in range(1,n+1)]]
        out[f'rain_sum_{n}d']=a.sum(axis=1,min_count=n)
        out[f'rain_wet_days_{n}d']=(a>0).sum(axis=1).where(a.notna().all(axis=1))
    out['rain_trend']=out.rain_lag_1d-out.rain_lag_2d
    out['season_sin']=np.sin(2*np.pi*out.issue_time.dt.dayofyear/365.25)
    out['season_cos']=np.cos(2*np.pi*out.issue_time.dt.dayofyear/365.25)
    out['monsoon']=out.issue_time.dt.month.isin([6,7,8,9]).astype(int)
    # Require a complete recent meteorological observation; other lags can be missing.
    ok=[]
    for lag in (1,2,3):
        cols=[f'rain_lag_{lag}d',f'wind_sin_lag{lag}',f'wind_cos_lag{lag}']+[f'{c}_lag{lag}' for c in CORE[1:-1]]
        ok.append(out[cols].notna().all(axis=1))
    out['usable_history']=pd.concat(ok,axis=1).any(axis=1)
    return out

def supervised(observations, labels, threshold=THRESHOLD):
    if not np.isfinite(threshold) or threshold<=0: raise ValueError('Invalid threshold')
    issues=labels.rename(columns={'period_end_utc':'target_end','rainfall_mm':'target_mm'}).copy()
    issues['issue_time']=issues.target_end-DAY
    f=features(observations,issues)
    f['target_end']=issues.target_end.to_numpy();f['target_mm']=issues.target_mm.to_numpy()
    f=f[f.usable_history & f.target_mm.notna()].copy()
    f['target_heavy']=(f.target_mm>=threshold).astype(int)
    return f.sort_values(['issue_time','location_id']).reset_index(drop=True)

def feature_columns(frame):
    return [c for c in frame if c not in {'location_id','issue_time','usable_history','target_end','target_mm','target_heavy'}]
