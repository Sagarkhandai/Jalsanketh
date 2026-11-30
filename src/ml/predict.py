"""Forecast using only locally generated and trusted model artifacts."""
import json
from pathlib import Path
import joblib,numpy as np,pandas as pd
from src.ingestion.validation import sha,load_verified
from src.ml.feature_engineering import features

def predict(observations, manifest, issue, model_dir='models'):
    root=Path(model_dir); metrics=json.loads((root/'model_metrics.json').read_text())
    if metrics.get('status')!='trained_historical_holdout':raise ValueError('Supervised model not trained on authentic historical labels')
    # Only use locally created/trusted bundles. Hash ensures consistency, not authenticity.
    path=root/'rainfall_bundle.joblib'
    if sha(path)!=metrics['bundle_sha256']:raise ValueError('Model checksum mismatch')
    bundle=joblib.load(path)
    obs,provenance=load_verified(observations,manifest,'observations')
    if any(provenance[k]!=bundle['observation_provenance'][k] for k in ('source_name','data_kind','window','units','resolution')):raise ValueError('Input provenance/schema differs from training')
    t=pd.Timestamp(issue)
    if t.tzinfo is None or t.tz_convert('UTC').hour!=3 or t.minute!=0 or t.second!=0 or t.microsecond!=0 or t.nanosecond!=0:raise ValueError('Issue time must be timezone aware and 03:00 UTC')
    t=t.tz_convert('UTC')
    if t<pd.Timestamp(metrics['partitions']['test']['first_issue']):raise ValueError('Replay before untouched test period would be in-sample')
    if t>pd.Timestamp.now(tz='UTC'):raise ValueError('Cannot issue in future')
    nodes=pd.DataFrame(bundle['locations']);nodes['issue_time']=t
    frame=features(obs,nodes)
    frame=frame[frame.usable_history].copy()
    if frame.empty:raise ValueError('No sufficient recent observations available at issue time')
    x=frame.reindex(columns=bundle['features']);p=bundle['classifier'].predict_proba(x)[:,1]
    return frame[['location_id','latitude','longitude','issue_time']].assign(target_end=t+pd.Timedelta(days=1),heavy_score=p,heavy_flag=p>=bundle['threshold'],predicted_mm=np.maximum(0,bundle['regressor'].predict(x)))
