"""Optional operator-verified terrain summaries; no inferred or default GIS values."""
import json
from pathlib import Path
import pandas as pd
from src.ingestion.validation import sha

def load_terrain(path,manifest_path,locations):
    m=json.loads(Path(manifest_path).read_text())
    for k in ('source_name','source_url','downloaded_at_utc','processing','resolution','coverage','license_or_terms','units','sha256'):
        if not m.get(k):raise ValueError(f'Missing terrain provenance: {k}')
    if m.get('synthetic') is not False or m['sha256']!=sha(path):raise ValueError('Terrain provenance gate failed')
    for k,v in {'hand_m':'m','slope_deg':'degree','impervious_fraction':'fraction'}.items():
        if m['units'].get(k)!=v:raise ValueError(f'Invalid unit: {k}')
    df=pd.read_csv(path);cols=['location_id','latitude','longitude','hand_m','slope_deg','impervious_fraction']
    if set(cols)-set(df) or df.location_id.duplicated().any():raise ValueError('Missing terrain columns or duplicate location')
    loc=pd.DataFrame(locations)[['location_id','latitude','longitude']];check=df.merge(loc,on='location_id',suffixes=('','_pilot'),how='left')
    if check.latitude_pilot.isna().any() or ((check.latitude-check.latitude_pilot).abs()>1e-5).any() or ((check.longitude-check.longitude_pilot).abs()>1e-5).any() or df[['latitude','longitude']].isna().any().any():raise ValueError('Terrain location mismatch')
    from src.flood_risk import assess
    for row in df.to_dict('records'):assess(hand_m=row['hand_m'],slope_deg=row['slope_deg'],impervious_fraction=row['impervious_fraction'])
    return df.set_index('location_id').to_dict('index'),m
