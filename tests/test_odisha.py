import json
from pathlib import Path
import pandas as pd,numpy as np
from src.odisha.train import split,FEATURES
from src.odisha.replay import replay
from src.forecast_loader import LOCATIONS
R=Path('data/processed');M=Path('models')
def test_labels_and_chronology():
 d=pd.read_csv(R/'odisha_supervised.csv');assert len(d)==4759;assert (d.heavy_rain==(d.target_mm>=64.5)).all();assert (d.target_mm>=0).all();assert (pd.to_datetime(d.target_date)-pd.to_datetime(d.issue_date)==pd.Timedelta(days=1)).all();assert (pd.to_datetime(d.feature_cutoff_ist)<pd.to_datetime(d.issue_time_ist)).all();assert not d.duplicated(['location_id','issue_date']).any();assert not {'target_mm','heavy_rain','target_date'}&set(FEATURES)
def test_purged_split():
 tr,v,t=split(pd.read_csv(R/'odisha_supervised.csv'));assert tr.target_date.max()<v.issue_date.min();assert v.target_date.max()<t.issue_date.min();assert all(x.heavy_rain.sum()>0 for x in [tr,v,t])
def test_actual_inference_matches_saved_holdout():
 p=pd.read_csv(M/'test_predictions.csv');date='2025-09-03';a=replay(R/'odisha_supervised.csv',M/'odisha_rainfall.joblib',date).sort_values('Station');b=p[p.issue_date==date].sort_values('Station');assert len(a)==len(b)>0;np.testing.assert_allclose(a.predicted_mm,b.predicted_mm);np.testing.assert_allclose(a.score,b.score,rtol=1e-5)
def test_metrics_match_saved_labels():
 p=pd.read_csv(M/'test_predictions.csv');m=json.loads((M/'model_metrics.json').read_text());assert len(p)==m['partitions']['test']['rows'];assert int(p.heavy_rain.sum())==m['partitions']['test']['positive'];assert abs((p.target_mm-p.predicted_mm).abs().mean()-m['regression']['test']['mae'])<1e-8

def test_pilot_points():
 assert len(LOCATIONS)==24;assert all(17<x['latitude']<23 and 81<x['longitude']<88 for x in LOCATIONS)
