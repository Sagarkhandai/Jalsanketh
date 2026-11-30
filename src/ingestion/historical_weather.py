"""Download ERA5 reanalysis for research only; not issuance-time observations.
No auto-training: reanalysis availability/revisions differ from real-time measurements.
"""
import argparse,json,hashlib
from pathlib import Path
import requests,pandas as pd
from src.forecast_loader import LOCATIONS,session
URL='https://archive-api.open-meteo.com/v1/archive'
VARS='temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,wind_direction_10m,precipitation,soil_moisture_0_to_7cm'
def download(start,end,output,location_ids):
    out=Path(output);out.mkdir(parents=True,exist_ok=True)
    for loc in LOCATIONS:
        if loc['location_id'] not in location_ids:continue
        params={'latitude':loc['latitude'],'longitude':loc['longitude'],'start_date':start,'end_date':end,'hourly':VARS,'timezone':'UTC','models':'era5','wind_speed_unit':'kmh'}
        p=out/f"era5_{loc['location_id']}_{start}_{end}.json"
        if p.exists():raise FileExistsError(p)
        with session() as s:
            r=s.get(URL,params=params,timeout=(5,60));r.raise_for_status();data=r.json()
        if not data.get('hourly') or not data.get('hourly_units'):raise ValueError('Incomplete archive response')
        with p.open('x',encoding='utf-8') as f:json.dump(data,f)
        meta={'source_name':'Open-Meteo ERA5 reanalysis','source_url':r.url,'downloaded_at_utc':pd.Timestamp.now(tz='UTC').isoformat(),'coverage':{'start':start,'end':end,'requested_location':loc,'grid_latitude':data.get('latitude'),'grid_longitude':data.get('longitude')},'resolution':'ERA5 ~0.25 degree; hourly; service interpolation possible','units':data['hourly_units'],'variables':VARS.split(','),'processing':'Raw JSON response; no imputation','data_kind':'reanalysis_research_only','synthetic':False,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'license_or_terms':'https://open-meteo.com/en/terms','availability_evidence':'Retrospective reanalysis; NOT proven available at historical issuance. Not eligible for primary training.'}
        p.with_suffix('.metadata.json').write_text(json.dumps(meta,indent=2))
        print(p)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--start',required=True);p.add_argument('--end',required=True);p.add_argument('--output',default='data/raw/reanalysis');p.add_argument('--locations',nargs='+',choices=[x['location_id'] for x in LOCATIONS],required=True);a=p.parse_args();download(a.start,a.end,a.output,a.locations)
