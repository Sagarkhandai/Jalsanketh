"""Convert genuine hourly station observations into complete 24-hour windows.
Input provenance and historical publication timestamps must be provided by the operator.
Precipitation is the sum of the preceding hour; other variables are hourly samples.
"""
import argparse,json
from pathlib import Path
import pandas as pd,numpy as np
from src.ingestion.validation import CORE,OPTIONAL,UNITS,sha,utc,validate

def prepare(raw,meta_file,output):
    raw=Path(raw);meta=json.loads(Path(meta_file).read_text())
    if meta.get('data_kind')!='observed_station' or meta.get('synthetic') is not False or meta.get('sha256')!=sha(raw):raise ValueError('Only provenance-attested hourly station observations accepted')
    for k in ('source_name','source_url','downloaded_at_utc','license_or_terms','coverage','availability_evidence','resolution','processing'):
        if not meta.get(k):raise ValueError(f'Missing {k}')
    if meta.get('precipitation_convention')!='preceding hour sum':raise ValueError('Confirm preceding-hour rainfall accumulation')
    d=pd.read_csv(raw);d['time_utc']=utc(d.time_utc);d['available_at_utc']=utc(d.available_at_utc)
    if (d.available_at_utc<d.time_utc).any() or d.duplicated(['location_id','time_utc']).any():raise ValueError('Invalid availability or duplicate hourly records')
    if not (d.time_utc==d.time_utc.dt.floor('h')).all():raise ValueError('Expected whole hourly timestamps')
    cols=CORE+[c for c in OPTIONAL if c in d]
    for c in cols:
        if meta.get('units',{}).get(c)!=UNITS[c]:raise ValueError(f'Wrong unit {c}')
        d[c]=pd.to_numeric(d[c],errors='raise')
    if (d.groupby('location_id')[['latitude','longitude']].nunique()>1).any().any():raise ValueError('Station coordinates vary')
    # Hour 03:00 belongs to the window ending at that timestamp.
    d['period_end_utc']=(d.time_utc-pd.Timedelta(hours=3)).dt.ceil('D')+pd.Timedelta(hours=3)
    rows=[]
    for (loc,end),g in d.groupby(['location_id','period_end_utc']):
        if len(g)!=24:continue
        r={'location_id':loc,'latitude':g.latitude.iloc[0],'longitude':g.longitude.iloc[0],'period_end_utc':end,'available_at_utc':g.available_at_utc.max()}
        for c in cols:
            if g[c].isna().any():r[c]=np.nan
            elif c=='rainfall_mm':r[c]=g[c].sum()
            elif c=='wind_direction_deg':
                z=np.exp(1j*np.deg2rad(g[c])).mean();r[c]=np.rad2deg(np.angle(z))%360 if abs(z)>1e-8 else np.nan
            else:r[c]=g[c].mean()
        rows.append(r)
    if not rows:raise ValueError('No complete 24h windows')
    result=pd.DataFrame(rows);result['period_end_utc']=result.period_end_utc.astype(str);result['available_at_utc']=result.available_at_utc.astype(str);result=validate(result,'observations')
    out=Path(output);out.parent.mkdir(parents=True,exist_ok=True);side=out.with_suffix('.metadata.json')
    if out.exists() or side.exists():raise FileExistsError(out)
    result.to_csv(out,index=False)
    meta.update(window='24h ending 03:00 UTC',resolution='hourly station observations aggregated to daily',sha256=sha(out),raw_sha256=sha(raw),processing=meta['processing']+'; complete 24-hour windows only, sum precipitation, circular mean wind direction, other variables arithmetic mean; missing values retained; availability is max source publication time',coverage={'start':str(result.period_end_utc.min()),'end':str(result.period_end_utc.max()),'locations':int(result.location_id.nunique())})
    side.write_text(json.dumps(meta,indent=2));print(out,side)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--raw',required=True);p.add_argument('--metadata',required=True);p.add_argument('--output',required=True);a=p.parse_args();prepare(a.raw,a.metadata,a.output)
