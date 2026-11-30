"""Extract official IMD NetCDF rainfall labels for explicitly matched grid cells.
The user must verify the source file's date convention before conversion.
"""
import argparse,json
from pathlib import Path
import pandas as pd,numpy as np
from src.ingestion.validation import sha,validate
SOURCE='https://www.imdpune.gov.in/cmpg/Griddata/Rainfall_25_NetCDF.html'

def convert(files,locations_file,output,date_convention,terms,source_note):
    import xarray as xr
    locations=json.loads(Path(locations_file).read_text());rows=[];raw=[]
    for f in files:
        raw.append({'name':Path(f).name,'sha256':sha(f)})
        with xr.open_dataset(f,decode_times=True,mask_and_scale=True) as ds:
            names={k.lower():k for k in ds.variables}
            lat=next((names[k] for k in ('latitude','lat') if k in names),None);lon=next((names[k] for k in ('longitude','lon') if k in names),None);t=names.get('time');r=next((names[k] for k in ('rainfall','rain','precipitation') if k in names),None)
            if None in (lat,lon,t,r):raise ValueError('Unrecognized NetCDF variables')
            units=str(ds[r].attrs.get('units','')).lower().strip()
            if units not in ('mm','mm/day','mm day-1','mm d-1','mm/day ','millimeter','millimetres'):raise ValueError(f'Unexpected rainfall units: {units}')
            for loc in locations:
                cell=ds[r].sel({lat:loc['latitude'],lon:loc['longitude']},method='nearest')
                glat=float(cell[lat]);glon=float(cell[lon]);dates=pd.to_datetime(cell[t].values,utc=True).normalize()+pd.Timedelta(hours=3)
                if date_convention=='start_date':dates+=pd.Timedelta(days=1)
                vals=np.asarray(cell.values,dtype=float).reshape(-1);vals=np.where(vals<0,np.nan,vals)
                rows.append(pd.DataFrame({'location_id':loc['location_id'],'latitude':glat,'longitude':glon,'period_end_utc':dates,'rainfall_mm':vals}))
    out=Path(output);out.parent.mkdir(parents=True,exist_ok=True)
    manifest=out.with_suffix('.metadata.json')
    if out.exists() or manifest.exists():raise FileExistsError(out)
    frame=pd.concat(rows,ignore_index=True);frame['period_end_utc']=frame.period_end_utc.astype(str);frame=validate(frame,'labels');frame.to_csv(out,index=False)
    meta={'source_name':'IMD 0.25° daily gridded gauge-based rainfall','source_url':SOURCE,'downloaded_at_utc':pd.Timestamp.now(tz='UTC').isoformat(),'processing':f'Local extraction from operator-supplied official files; nearest grid cell; date convention {date_convention}; negative fill values missing; {source_note}','license_or_terms':terms,'sha256':sha(out),'data_kind':'authoritative_observation_grid','synthetic':False,'window':'24h ending 03:00 UTC','units':{'rainfall_mm':'mm'},'coverage':{'start':str(frame.period_end_utc.min()),'end':str(frame.period_end_utc.max()),'locations':int(frame.location_id.nunique())},'resolution':'0.25 degree daily','availability_evidence':'Retrospective ground-truth labels only; never used as features unless separately supplied with documented availability.','raw_files':raw}
    manifest.write_text(json.dumps(meta,indent=2));print(out,manifest)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('files',nargs='+');p.add_argument('--locations',default='data/metadata/pilot_locations.json');p.add_argument('--output',required=True);p.add_argument('--date-convention',choices=['start_date','end_date'],required=True);p.add_argument('--terms',required=True);p.add_argument('--source-note',required=True,help='Record source download date and evidence for date convention');a=p.parse_args();convert(a.files,a.locations,a.output,a.date_convention,a.terms,a.source_note)
