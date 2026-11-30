"""Independent location forecasts; no synthetic fallback or ML substitution."""
import json,logging,time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import pandas as pd
import numpy as np
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

ROOT=Path(__file__).resolve().parents[1]
LOCATIONS=json.loads((ROOT/'data/metadata/pilot_locations.json').read_text())
URL='https://api.open-meteo.com/v1/forecast'
VARS={'precipitation':'mm','temperature_2m':'°C','relative_humidity_2m':'%','surface_pressure':'hPa','wind_speed_10m':'km/h','wind_direction_10m':'°'}
LOG=logging.getLogger(__name__)

def session():
    s=requests.Session();s.mount('https://',HTTPAdapter(max_retries=Retry(total=1,backoff_factor=.4,status_forcelist=[429,500,502,503,504],allowed_methods=['GET'],respect_retry_after_header=False)));return s

def parse_hourly(payload,requested_lat,requested_lon):
    if payload.get('utc_offset_seconds')!=0:raise ValueError('Expected UTC forecast')
    if abs(float(payload['latitude'])-requested_lat)>.5 or abs(float(payload['longitude'])-requested_lon)>.5:raise ValueError('Unexpected forecast grid coordinate')
    for k,v in VARS.items():
        if payload['hourly_units'].get(k)!=v:raise ValueError(f'Unexpected unit for {k}')
    df=pd.DataFrame(payload['hourly']);df['time']=pd.to_datetime(df.time,utc=True,errors='raise')
    if df.time.duplicated().any() or not df.time.is_monotonic_increasing:raise ValueError('Invalid hourly timestamps')
    for k in VARS:df[k]=pd.to_numeric(df[k],errors='raise')
    for k,lo,hi in [('precipitation',0,None),('relative_humidity_2m',0,100),('wind_speed_10m',0,None),('wind_direction_10m',0,360),('surface_pressure',500,1100),('temperature_2m',-70,65)]:
        s=df[k].dropna()
        if (~np.isfinite(s)).any() or (s<lo).any() or (hi is not None and (s>hi).any()):raise ValueError(f'Invalid values for {k}')
    return df

@lru_cache(maxsize=128)
def _fetch(lat,lon,bucket):
    # Time-bucket caching; exceptions aren't cached.
    with session() as s:
        r=s.get(URL,params={'latitude':lat,'longitude':lon,'hourly':','.join(VARS),'timezone':'UTC','forecast_days':3,'wind_speed_unit':'kmh','precipitation_unit':'mm','temperature_unit':'celsius'},timeout=(4,10));r.raise_for_status();payload=r.json()
    df=parse_hourly(payload,lat,lon)
    return df,pd.Timestamp.now(tz='UTC'),float(payload['latitude']),float(payload['longitude'])

def fetch_live_station_forecast(lat,lon):
    return _fetch(float(lat),float(lon),int(time.time()//900))

def summarize(df,start):
    # Hourly precipitation represents the preceding hour. Exclude start itself.
    wanted=pd.date_range(start+pd.Timedelta(hours=1),periods=24,freq='h')
    win=df.set_index('time').reindex(wanted)
    if win.precipitation.isna().any():raise ValueError('Incomplete 24-hour precipitation window')
    return float(win.precipitation.sum()),win.reset_index(names='time')

def fetch_all(locations=None,now=None,fetcher=fetch_live_station_forecast):
    locations=LOCATIONS if locations is None else locations
    now=pd.Timestamp.now(tz='UTC') if now is None else pd.Timestamp(now).tz_convert('UTC')
    start=now.ceil('h');end=start+pd.Timedelta(days=1)
    def one(loc):
        rec={**loc,'window_start':start,'window_end':end,'status':'unavailable','source':'Open-Meteo NWP','rainfall_mm':None}
        try:
            df,retrieved,glat,glon=fetcher(loc['latitude'],loc['longitude']);amount,window=summarize(df,start)
            rec.update(status='available',rainfall_mm=amount,retrieved_at=retrieved,grid_latitude=glat,grid_longitude=glon)
            return rec,window.assign(location_id=loc['location_id'])
        except (requests.RequestException,ValueError,KeyError,TypeError) as exc:
            LOG.warning('Forecast unavailable for %s: %s',loc['location_id'],exc);rec['reason']=str(exc);return rec,None
    with ThreadPoolExecutor(max_workers=4) as pool:results=list(pool.map(one,locations))
    frames=[f for _,f in results if f is not None]
    return pd.DataFrame([r for r,_ in results]),pd.concat(frames,ignore_index=True) if frames else pd.DataFrame()
