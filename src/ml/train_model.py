"""Train on verified historical labels; validation selects model and alert threshold.
The final test set is only evaluated after model and threshold selection.
"""
import argparse,json,os,tempfile
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.pipeline import make_pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
from sklearn.dummy import DummyClassifier,DummyRegressor
from sklearn.linear_model import LogisticRegression,Ridge
from sklearn.ensemble import RandomForestClassifier,RandomForestRegressor
from sklearn.metrics import (accuracy_score,precision_score,recall_score,f1_score,average_precision_score,roc_auc_score,brier_score_loss,confusion_matrix,mean_absolute_error,mean_squared_error)
from src.ingestion.validation import load_verified,sha
from src.ml.feature_engineering import supervised,feature_columns,THRESHOLD

def split(frame, val_start, test_start):
    v=pd.Timestamp(val_start);t=pd.Timestamp(test_start)
    if v.tzinfo is None or t.tzinfo is None or v>=t: raise ValueError('Provide increasing timezone-aware split dates')
    a=frame[(frame.issue_time<v)&(frame.target_end<=v)]
    b=frame[(frame.issue_time>=v)&(frame.issue_time<t)&(frame.target_end<=t)]
    c=frame[frame.issue_time>=t]
    if any(x.empty for x in (a,b,c)): raise ValueError('Empty chronological partition')
    if any(x.target_heavy.nunique()!=2 for x in (a,b,c)): raise ValueError('Each partition needs both classes; expand date coverage')
    return a,b,c

def classify_metrics(y,p,threshold):
    pred=(p>=threshold).astype(int);tn,fp,fn,tp=confusion_matrix(y,pred,labels=[0,1]).ravel()
    return dict(accuracy=float(accuracy_score(y,pred)),precision=float(precision_score(y,pred,zero_division=0)),recall=float(recall_score(y,pred,zero_division=0)),f1=float(f1_score(y,pred,zero_division=0)),average_precision=float(average_precision_score(y,p)),roc_auc=float(roc_auc_score(y,p)),brier=float(brier_score_loss(y,p)),csi=float(tp/max(1,tp+fp+fn)),false_alarm_ratio=float(fp/max(1,tp+fp)),confusion_matrix={'tn':int(tn),'fp':int(fp),'fn':int(fn),'tp':int(tp)})

def reg_metrics(y,p):
    return {'mae_mm':float(mean_absolute_error(y,p)),'rmse_mm':float(np.sqrt(mean_squared_error(y,p)))}

def fit_models(train,val,features):
    from xgboost import XGBClassifier,XGBRegressor
    def pipe(model): return make_pipeline(SimpleImputer(strategy='median',keep_empty_features=True,add_indicator=True),StandardScaler(),model)
    w=(train.target_heavy==0).sum()/max(1,(train.target_heavy==1).sum())
    classifiers={'dummy':DummyClassifier(strategy='prior'),'logistic':LogisticRegression(class_weight='balanced',max_iter=1000,random_state=42),'random_forest':RandomForestClassifier(n_estimators=150,min_samples_leaf=5,class_weight='balanced_subsample',n_jobs=2,random_state=42),'xgboost':XGBClassifier(n_estimators=150,max_depth=4,learning_rate=.05,scale_pos_weight=w,n_jobs=2,random_state=42,eval_metric='logloss')}
    regressors={'dummy_median':DummyRegressor(strategy='median'),'ridge':Ridge(alpha=1),'random_forest':RandomForestRegressor(n_estimators=150,min_samples_leaf=5,n_jobs=2,random_state=42),'xgboost':XGBRegressor(n_estimators=150,max_depth=4,learning_rate=.05,n_jobs=2,random_state=42)}
    cm={};rm={}; fitted_c={};fitted_r={}
    for name,model in classifiers.items():
        p=pipe(model).fit(train[features],train.target_heavy);pred=p.predict_proba(val[features])[:,1]
        # Max validation F1; break ties toward higher threshold. Never inspect test here.
        th=max(np.linspace(.05,.95,19),key=lambda x:(f1_score(val.target_heavy,pred>=x,zero_division=0),x))
        cm[name]={'threshold':float(th),**classify_metrics(val.target_heavy,pred,th)};fitted_c[name]=p
    for name,model in regressors.items():
        p=pipe(model).fit(train[features],train.target_mm);pred=np.maximum(0,p.predict(val[features]));rm[name]=reg_metrics(val.target_mm,pred);fitted_r[name]=p
    cn=max(cm,key=lambda k:cm[k]['average_precision']);rn=min(rm,key=lambda k:rm[k]['mae_mm'])
    return fitted_c[cn],fitted_r[rn],cn,rn,cm,rm,fitted_c['dummy'],fitted_r['dummy_median']

def run(args):
    obs,om=load_verified(args.observations,args.observation_manifest,'observations');labels,lm=load_verified(args.labels,args.label_manifest,'labels')
    panel=supervised(obs,labels,args.heavy_threshold)
    train,val,test=split(panel,args.val_start,args.test_start)
    # No columns selected using validation or test.
    cols=[c for c in feature_columns(train) if train[c].notna().any()]
    c,r,cn,rn,cm,rm,dc,dr=fit_models(train,val,cols);th=cm[cn]['threshold']
    metrics={'status':'trained_historical_holdout','operationally_validated':False,'probability_calibrated':False,'target':'next 24h rainfall ending 03:00 UTC','heavy_threshold_mm':args.heavy_threshold,'feature_columns':cols,'source_provenance':{'observations':om,'labels':lm},'raw_counts':{'observations':len(obs),'labels':len(labels),'missing_labels':int(labels.rainfall_mm.isna().sum()),'usable_labeled_examples':len(panel),'excluded_labels_or_history':len(labels)-len(panel)},'partitions':{name:{'n':len(x),'heavy_events':int(x.target_heavy.sum()),'first_issue':str(x.issue_time.min()),'last_issue':str(x.issue_time.max()),'locations':int(x.location_id.nunique())} for name,x in [('train',train),('validation',val),('test',test)]},'validation_classification':cm,'validation_regression':rm,'selected_classifier':cn,'selected_regressor':rn,'decision_threshold':th,'test_classification':classify_metrics(test.target_heavy,c.predict_proba(test[cols])[:,1],th),'test_regression':reg_metrics(test.target_mm,np.maximum(0,r.predict(test[cols]))),'test_baseline_classification':classify_metrics(test.target_heavy,dc.predict_proba(test[cols])[:,1],.5),'test_baseline_regression':reg_metrics(test.target_mm,np.maximum(0,dr.predict(test[cols]))),'limitations':['Provenance is operator-attested; check source independently.','Raw scores are not calibrated probabilities.','Spatial generalization and operational readiness not established.']}
    out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
    if any((out/f).exists() for f in ('rainfall_bundle.joblib','test_predictions.csv')): raise FileExistsError('Use a new output directory; existing trained artifacts protected')
    bundle=out/'rainfall_bundle.joblib';joblib.dump({'classifier':c,'regressor':r,'features':cols,'threshold':th,'heavy_threshold_mm':args.heavy_threshold,'locations':train[['location_id','latitude','longitude']].drop_duplicates().to_dict('records'),'observation_provenance':om},bundle)
    metrics['bundle_sha256']=sha(bundle)
    test[['location_id','issue_time','target_end','target_mm','target_heavy']].assign(predicted_mm=np.maximum(0,r.predict(test[cols])),heavy_score=c.predict_proba(test[cols])[:,1]).to_csv(out/'test_predictions.csv',index=False)
    (out/'model_metrics.json').write_text(json.dumps(metrics,indent=2),encoding='utf-8')
    print(json.dumps({k:metrics[k] for k in ('status','partitions','selected_classifier','selected_regressor','test_classification','test_regression')},indent=2))
    return metrics

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ('observations','observation-manifest','labels','label-manifest','val-start','test-start'):p.add_argument('--'+k,required=True)
    p.add_argument('--output',default='models');p.add_argument('--heavy-threshold',type=float,default=THRESHOLD);run(p.parse_args())
if __name__=='__main__':main()
