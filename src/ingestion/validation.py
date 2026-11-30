"""Validate externally supplied observations and their provenance manifest.
A manifest is an auditable operator declaration, not independent authentication.
"""
import hashlib, json
from pathlib import Path
import pandas as pd
import numpy as np

DAY = pd.Timedelta(days=1)
CORE = ['rainfall_mm','temperature_c','humidity_pct','surface_pressure_hpa','wind_speed_kmh','wind_direction_deg']
OPTIONAL = ['soil_moisture_m3m3','elevation_m','slope_deg']
KEY = ['location_id','period_end_utc']
ALLOWED = {'observed_station','authoritative_observation_grid','satellite_precipitation_estimate'}
UNITS = dict(zip(CORE+OPTIONAL,['mm','degC','%','hPa','km/h','degree','m3/m3','m','degree']))

def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def load_verified(path, manifest_path, role):
    path=Path(path); m=json.loads(Path(manifest_path).read_text())
    if role not in ('observations','labels'): raise ValueError('Invalid role')
    if any(x in path.name.lower() for x in ('demo','synthetic','simulated')) or 'demo' in [p.lower() for p in path.parts]:
        raise ValueError('Demo data forbidden in real training')
    for k in ('source_name','source_url','downloaded_at_utc','processing','license_or_terms','sha256','data_kind','window','units','coverage','resolution','availability_evidence'):
        if not m.get(k): raise ValueError(f'Missing provenance field: {k}')
    if m['data_kind'] not in ALLOWED or m.get('synthetic') is not False or m['sha256'] != sha(path):
        raise ValueError('Data type, synthetic flag or SHA-256 failed provenance gate')
    if role=='observations' and m['data_kind']=='satellite_precipitation_estimate':
        raise ValueError('Supply an observation panel including meteorological variables')
    if m['window']!='24h ending 03:00 UTC': raise ValueError('Expected common 24h window ending 03:00 UTC (08:30 IST)')
    columns=CORE if role=='observations' else ['rainfall_mm']
    for k in columns:
        if m['units'].get(k)!=UNITS[k]: raise ValueError(f'Invalid unit: {k}')
    df=pd.read_csv(path,dtype={'location_id':str})
    if role=='observations':
        for k in OPTIONAL:
            if k in df and m['units'].get(k)!=UNITS[k]: raise ValueError(f'Invalid unit: {k}')
    return validate(df,role),m

def utc(series):
    # Reject naive timestamps: the timezone must be explicit.
    if not series.astype(str).str.contains(r'(?:Z|[+-]\d\d:\d\d)$',regex=True).all():
        raise ValueError('Use timezone-aware ISO 8601 timestamps')
    return pd.to_datetime(series,utc=True,errors='raise',format='mixed')

def validate(df,role):
    df=df.copy()
    required=KEY+['latitude','longitude','rainfall_mm']+(CORE[1:]+['available_at_utc'] if role=='observations' else [])
    if set(required)-set(df): raise ValueError(f'Missing columns: {set(required)-set(df)}')
    if df.empty or df.location_id.isna().any() or df.location_id.astype(str).str.strip().eq('').any(): raise ValueError('Empty panel or missing location ID')
    df['period_end_utc']=utc(df['period_end_utc'])
    if not ((df.period_end_utc.dt.hour==3)&(df.period_end_utc.dt.minute==0)&(df.period_end_utc.dt.second==0)&(df.period_end_utc.dt.microsecond==0)&(df.period_end_utc.dt.nanosecond==0)).all(): raise ValueError('Period ends must be 03:00 UTC')
    if df.duplicated(KEY).any(): raise ValueError('Duplicate location / period')
    if role=='observations':
        df['available_at_utc']=utc(df['available_at_utc'])
        if (df.available_at_utc<df.period_end_utc).any(): raise ValueError('Completed-window observations cannot be available before window end')
    limits={'latitude':(17.70,22.65),'longitude':(81.25,87.55),'rainfall_mm':(0,None),'temperature_c':(-40,65),'humidity_pct':(0,100),'surface_pressure_hpa':(500,1100),'wind_speed_kmh':(0,None),'wind_direction_deg':(0,360),'soil_moisture_m3m3':(0,1),'elevation_m':(-50,3000),'slope_deg':(0,90)}
    for k,(lo,hi) in limits.items():
        if k not in df: continue
        df[k]=pd.to_numeric(df[k],errors='raise')
        s=df[k].dropna()
        if (~np.isfinite(s)).any() or (s<lo).any() or (hi is not None and (s>hi).any()): raise ValueError(f'Invalid values: {k}')
    if df[['latitude','longitude']].isna().any().any(): raise ValueError('Missing coordinates')
    if (df.groupby('location_id')[['latitude','longitude']].nunique()>1).any().any(): raise ValueError('Location coordinates must be constant')
    return df.sort_values(KEY).reset_index(drop=True)
