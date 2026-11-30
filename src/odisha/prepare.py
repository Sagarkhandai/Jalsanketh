"""Build a retrospective station-to-IMD-grid supervised dataset without target-period weather."""
from pathlib import Path
import argparse, hashlib, json
import numpy as np
import pandas as pd
import xarray as xr

SOURCES={
 'temperature':('temprature_tel_hr_odisha_od_2021_2025.csv',-5,55),
 'humidity':('humid_tel_hr_odisha_od_2021_2025.csv',0,100),
 'wind_speed':('wind_speed_tel_hr_odisha_od_1970_2025.csv',0,200),
 'wind_direction':('wind_direction_tel_hr_odisha_od_1970_2025.csv',0,360),
 'solar':('solar_rediation_tel_hr_odisha_od_2021_2025.csv',0,1600),
}
KEY=['Station','Latitude','Longitude']; MIN_HOURS=18

def digest(p):
 with open(p,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def station_daily(path,field,low,high):
 cols=pd.read_csv(path,nrows=0).columns; value=cols[-1]
 d=pd.read_csv(path,usecols=KEY+['District','Data Acquisition Time',value],low_memory=False)
 d['time']=pd.to_datetime(d['Data Acquisition Time'],format='%d-%m-%Y %H:%M',errors='coerce')
 d['v']=pd.to_numeric(d[value],errors='coerce'); n=len(d)
 d=d.dropna(subset=KEY+['time','v']); d=d[d.v.between(low,high)&d.Latitude.between(17,23)&d.Longitude.between(81,88)]
 d=d[d.time.dt.minute.eq(0)&d.time.dt.second.eq(0)]
 # Remove conflicts, not average them. Identical repeats collapse.
 k=KEY+['time']; d=d.drop_duplicates(k+['v']); conflicting=d.duplicated(k,keep=False); conflicts=int(conflicting.sum());d=d[~conflicting]
 # Assume NWDP timestamps are local IST. Issue 08:30; use only readings through 06:00.
 # A reading at 07:00 or later belongs to the following day's feature window.
 d['issue_date']=(d.time-pd.Timedelta(hours=7)).dt.normalize()+pd.Timedelta(days=1)
 d=d[d.issue_date.dt.year.eq(2025)]
 g=KEY+['issue_date']; stats=d.groupby(g).v.agg(['count','mean','min','max']).reset_index()
 stats=stats[stats['count']>=MIN_HOURS]
 if field=='wind_direction':
  d['sin']=np.sin(np.deg2rad(d.v));d['cos']=np.cos(np.deg2rad(d.v));a=d.groupby(g)[['sin','cos']].mean().reset_index();stats=stats[g].merge(a,on=g).rename(columns={'sin':'wind_sin','cos':'wind_cos'})
 else:
  stats=stats[g+['mean','min','max']].rename(columns={x:f'{field}_{x}' for x in ['mean','min','max']})
 return stats, d[KEY+['District']].drop_duplicates(KEY), {'file':path.name,'raw_rows':n,'conflicting_rows_excluded':conflicts,'usable_station_days':len(stats),'sha256':digest(path),'value_column':value}

def build(raw,out):
 out.mkdir(parents=True,exist_ok=True); frames={};metadata={}; sites=[]
 for field,(filename,lo,hi) in SOURCES.items():
  f,s,m=station_daily(raw/filename,field,lo,hi);frames[field]=f;sites.append(s);metadata[field]=m; print(field,len(f),flush=True)
 g=KEY+['issue_date']; panel=frames['temperature'].merge(frames['humidity'],on=g,how='inner',validate='one_to_one')
 for field in ['wind_speed','wind_direction','solar']:panel=panel.merge(frames[field],on=g,how='left',validate='one_to_one')
 panel=panel.merge(pd.concat(sites).drop_duplicates(KEY),on=KEY,how='left',validate='many_to_one')
 nc=raw/'RF25_ind2025_rfp25.nc'; ds=xr.open_dataset(nc); rain=ds.RAINFALL
 # Nearest 0.25-degree grid node; not a point gauge target.
 loc=panel[KEY+['District']].drop_duplicates(KEY).sort_values(KEY).reset_index(drop=True);loc['location_id']=['OD%03d'%(i+1) for i in range(len(loc))]
 loc['grid_latitude']=rain.LATITUDE.sel(LATITUDE=xr.DataArray(loc.Latitude.to_numpy(),dims='site'),method='nearest').values
 loc['grid_longitude']=rain.LONGITUDE.sel(LONGITUDE=xr.DataArray(loc.Longitude.to_numpy(),dims='site'),method='nearest').values
 gr=rain.sel(LATITUDE=xr.DataArray(loc.grid_latitude.to_numpy(),dims='site'),LONGITUDE=xr.DataArray(loc.grid_longitude.to_numpy(),dims='site')).transpose('TIME','site').values
 labels=pd.DataFrame(gr,index=pd.to_datetime(ds.TIME.values),columns=loc.location_id).rename_axis('target_date').reset_index().melt(id_vars='target_date',var_name='location_id',value_name='target_mm')
 labels.loc[(labels.target_mm<0)|(~np.isfinite(labels.target_mm)),'target_mm']=np.nan
 panel=panel.merge(loc.drop(columns='District'),on=KEY,validate='many_to_one');panel['target_date']=panel.issue_date+pd.Timedelta(days=1)
 panel=panel.merge(labels,on=['location_id','target_date'],how='left',validate='one_to_one').dropna(subset=['target_mm'])
 panel['issue_time_ist']=panel.issue_date+pd.Timedelta(hours=8,minutes=30);panel['feature_cutoff_ist']=panel.issue_date+pd.Timedelta(hours=6);panel['target_end_ist']=panel.target_date+pd.Timedelta(hours=8,minutes=30)
 panel['heavy_rain']=(panel.target_mm>=64.5).astype(int); doy=panel.issue_date.dt.dayofyear;panel['season_sin']=np.sin(2*np.pi*doy/365.25);panel['season_cos']=np.cos(2*np.pi*doy/365.25)
 panel=panel.sort_values(['issue_date','location_id']);panel.to_csv(out/'odisha_supervised.csv',index=False);loc.to_csv(out/'odisha_stations.csv',index=False);labels.to_csv(out/'odisha_imd_daily.csv',index=False)
 meta={'sources':metadata,'target':{'file':nc.name,'sha256':digest(nc),'source':'IMD 0.25-degree daily gauge-based gridded rainfall','units':'mm','convention':'Assume date labels 24 hours ending 08:30 IST; verify against IMD product metadata.'},'availability':'Acquisition times treated as observation times in IST; historical publication/receipt times unknown. 2.5-hour cutoff buffer is an assumption, not proof of operational availability. Retrospective research only.','features':'Past station measurements only; pressure not overlapping; raw NWDP rain excluded because interval vs cumulative semantics and zero omission unresolved. No archive-derived rainfall lag in primary model.','rows':len(panel),'positive':int(panel.heavy_rain.sum()),'stations':int(panel.location_id.nunique())}
 (out/'odisha_provenance.json').write_text(json.dumps(meta,indent=2));print(meta['rows'],meta['positive'],meta['stations']);print(panel.groupby(panel.issue_date.dt.month).heavy_rain.agg(['count','sum']))

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--raw',type=Path,required=True);p.add_argument('--output',type=Path,default=Path('data/processed'));a=p.parse_args();build(a.raw,a.output)
