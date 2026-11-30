"""Train real-data retrospective research models; test never enters fitting or selection."""
import argparse,json
from pathlib import Path
import joblib,numpy as np,pandas as pd,sklearn,xgboost
from sklearn.pipeline import make_pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
from sklearn.dummy import DummyClassifier,DummyRegressor
from sklearn.linear_model import LogisticRegression,Ridge
from sklearn.ensemble import RandomForestClassifier,RandomForestRegressor
from sklearn.metrics import (accuracy_score,precision_score,recall_score,f1_score,average_precision_score,roc_auc_score,brier_score_loss,confusion_matrix,mean_absolute_error,mean_squared_error,precision_recall_curve)
from xgboost import XGBClassifier,XGBRegressor
FEATURES=['Latitude','Longitude','temperature_mean','temperature_min','temperature_max','humidity_mean','humidity_min','humidity_max','wind_speed_mean','wind_speed_min','wind_speed_max','wind_sin','wind_cos','solar_mean','solar_min','solar_max','season_sin','season_cos']
VAL=pd.Timestamp('2025-07-01');TEST=pd.Timestamp('2025-09-01')

def split(d):
 # Purge label windows crossing the next partition boundary; date represents issuance.
 t=pd.to_datetime(d.issue_date); end=pd.to_datetime(d.target_date)
 return (d[(t<VAL)&(end<VAL)],d[(t>=VAL)&(t<TEST)&(end<TEST)],d[t>=TEST])

def cls_metrics(y,p,th):
 q=(p>=th).astype(int);tn,fp,fn,tp=confusion_matrix(y,q,labels=[0,1]).ravel();both=len(np.unique(y))==2
 return dict(accuracy=float(accuracy_score(y,q)),precision=float(precision_score(y,q,zero_division=0)),recall=float(recall_score(y,q,zero_division=0)),f1=float(f1_score(y,q,zero_division=0)),average_precision=float(average_precision_score(y,p)) if both else None,roc_auc=float(roc_auc_score(y,p)) if both else None,brier=float(brier_score_loss(y,p)),csi=float(tp/max(1,tp+fp+fn)),confusion_matrix={'tn':int(tn),'fp':int(fp),'fn':int(fn),'tp':int(tp)},threshold=float(th))

def reg_metrics(y,p):return {'mae':float(mean_absolute_error(y,p)),'rmse':float(np.sqrt(mean_squared_error(y,p)))}
def threshold(y,p):
 precision,recall,thresholds=precision_recall_curve(y,p);f=2*precision[:-1]*recall[:-1]/np.maximum(precision[:-1]+recall[:-1],1e-12)
 return float(thresholds[np.argmax(f)]) if len(thresholds) else .5

def train(data,out):
 d=pd.read_csv(data);tr,va,te=split(d);out.mkdir(parents=True,exist_ok=True)
 if min(tr.heavy_rain.sum(),va.heavy_rain.sum(),te.heavy_rain.sum())<1:raise ValueError('Insufficient positive samples in at least one split')
 X=tr[FEATURES];v=va[FEATURES];t=te[FEATURES];y=tr.heavy_rain;ratio=(len(y)-y.sum())/y.sum()
 def pipe(m):return make_pipeline(SimpleImputer(strategy='median',add_indicator=True),m)
 cs={'Dummy prior':pipe(DummyClassifier(strategy='prior')),'Logistic regression':make_pipeline(SimpleImputer(strategy='median',add_indicator=True),StandardScaler(),LogisticRegression(class_weight='balanced',max_iter=1000,random_state=42)),'Random forest':pipe(RandomForestClassifier(n_estimators=200,min_samples_leaf=5,class_weight='balanced_subsample',random_state=42,n_jobs=2)),'XGBoost':pipe(XGBClassifier(n_estimators=160,max_depth=3,learning_rate=.04,subsample=.85,colsample_bytree=.85,scale_pos_weight=ratio,eval_metric='logloss',random_state=42,n_jobs=2))}
 rs={'Dummy mean':pipe(DummyRegressor(strategy='mean')),'Dummy median':pipe(DummyRegressor(strategy='median')),'Ridge':make_pipeline(SimpleImputer(strategy='median',add_indicator=True),StandardScaler(),Ridge(alpha=10)),'Random forest':pipe(RandomForestRegressor(n_estimators=200,min_samples_leaf=5,random_state=42,n_jobs=2)),'XGBoost':pipe(XGBRegressor(n_estimators=220,max_depth=4,learning_rate=.04,subsample=.85,colsample_bytree=.85,random_state=42,n_jobs=2))}
 cv={};rv={};ct={}
 for name,m in cs.items():
  m.fit(X,y);p=m.predict_proba(v)[:,1];th=threshold(va.heavy_rain,p) if name!='Dummy prior' else .5;ct[name]=th;cv[name]=cls_metrics(va.heavy_rain,p,th)
 for name,m in rs.items():
  m.fit(X,tr.target_mm);rv[name]=reg_metrics(va.target_mm,np.maximum(0,m.predict(v)))
 c=max(cv,key=lambda k:cv[k]['average_precision']);r=min((k for k in rv if not k.startswith('Dummy')),key=lambda k:rv[k]['mae'])
 p=cs[c].predict_proba(t)[:,1];pred=np.maximum(0,rs[r].predict(t));cm=cls_metrics(te.heavy_rain,p,ct[c]);rm=reg_metrics(te.target_mm,pred)
 ptest=te[['location_id','Station','District','Latitude','Longitude','grid_latitude','grid_longitude','issue_date','target_date','target_mm','heavy_rain']].copy();ptest['score']=p;ptest['predicted_mm']=pred;ptest['predicted_heavy']=(p>=ct[c]).astype(int);ptest.to_csv(out/'test_predictions.csv',index=False)
 metrics={'status':'trained_retrospective_research','threshold_mm':64.5,'features':FEATURES,'partitions':{k:{'rows':len(a),'positive':int(a.heavy_rain.sum()),'start':a.issue_date.min(),'end':a.issue_date.max()} for k,a in [('train',tr),('validation',va),('test',te)]},'classification':{'selected':c,'validation_candidates':cv,'test':cm,'dummy_test':cls_metrics(te.heavy_rain,cs['Dummy prior'].predict_proba(t)[:,1],.5)},'regression':{'selected':r,'validation_candidates':rv,'test':rm,'dummy_test':reg_metrics(te.target_mm,np.maximum(0,rs['Dummy mean'].predict(t))),'dummy_median_test':reg_metrics(te.target_mm,np.maximum(0,rs['Dummy median'].predict(t))),'selection_note':'Best learned candidate by validation MAE; compare explicitly against constant baselines. Do not claim improvement if baseline is better.'},'limitations':['Only 2025 targets; single-year split and one test positive; scores uncalibrated.','Split calendar dates selected after inspecting dataset coverage and event counts; independent fit/tuning split but not preregistered.','Station timestamp timezone and receipt latency not verified; gridded date convention assumed. Retrospective evaluation, not operational validation.','Pressure and trustworthy historical rainfall lags unavailable; no verified flood labels or terrain.'],'versions':{'sklearn':sklearn.__version__,'xgboost':xgboost.__version__,'numpy':np.__version__,'pandas':pd.__version__}}
 (out/'model_metrics.json').write_text(json.dumps(metrics,indent=2,allow_nan=False));joblib.dump({'classifier':cs[c],'regressor':rs[r],'features':FEATURES,'threshold':ct[c],'status':metrics['status']},out/'odisha_rainfall.joblib',compress=3);print(json.dumps({k:metrics[k] for k in ['partitions','classification','regression']},indent=2))

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--data',type=Path,default=Path('data/processed/odisha_supervised.csv'));p.add_argument('--output',type=Path,default=Path('models'));a=p.parse_args();train(a.data,a.output)
