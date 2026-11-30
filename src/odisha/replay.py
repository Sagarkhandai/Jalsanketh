"""Re-run model inference on historical inputs; never uses the target columns as inputs."""
from pathlib import Path
import argparse,joblib,pandas as pd,numpy as np
from src.odisha.train import FEATURES

def replay(data,model,date):
 d=pd.read_csv(data);d=d[d.issue_date==date].copy();b=joblib.load(model)
 if b['features']!=FEATURES:raise ValueError('Model schema mismatch')
 if d.empty:raise ValueError('No available station features for this date')
 d['score']=b['classifier'].predict_proba(d[FEATURES])[:,1];d['predicted_mm']=np.maximum(0,b['regressor'].predict(d[FEATURES]));d['predicted_heavy']=(d.score>=b['threshold']).astype(int)
 return d[['Station','District','issue_date','target_date','target_mm','predicted_mm','score','predicted_heavy']]
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--date',required=True);p.add_argument('--data',type=Path,default=Path('data/processed/odisha_supervised.csv'));p.add_argument('--model',type=Path,default=Path('models/odisha_rainfall.joblib'));a=p.parse_args();print(replay(a.data,a.model,a.date).to_string(index=False))
