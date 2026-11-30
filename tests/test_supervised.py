"""Manufactured fixtures are software tests only, never a meteorological evaluation."""
import json
import pandas as pd,numpy as np,pytest
from src.ingestion.validation import validate,load_verified,sha
from src.ml.feature_engineering import supervised,features,feature_columns
from src.ml.train_model import split,fit_models,classify_metrics,reg_metrics

def fixture():
    dates=pd.date_range('2020-01-01T03:00Z',periods=120,freq='D');n=len(dates)
    d=pd.DataFrame({'location_id':'test-only','latitude':20.5,'longitude':85.0,'period_end_utc':dates.astype(str),'available_at_utc':dates.astype(str),'rainfall_mm':np.where(np.arange(n)%5==0,80.,3.),'temperature_c':25.,'humidity_pct':80.,'surface_pressure_hpa':950.,'wind_speed_kmh':10.,'wind_direction_deg':180.})
    return d

def panel():
    d=fixture();return validate(d,'observations'),validate(d,'labels')

def test_target_future_and_leakage():
    obs,labels=panel();a=supervised(obs,labels);row=a.iloc[10];issue=row.issue_time
    assert row.target_end==issue+pd.Timedelta(days=1)
    assert row.target_mm==labels.loc[labels.period_end_utc==row.target_end,'rainfall_mm'].iloc[0]
    changed=obs.copy();changed.loc[changed.period_end_utc>issue,['rainfall_mm','temperature_c','humidity_pct']]=999
    b=supervised(changed,labels);cols=feature_columns(a)
    pd.testing.assert_series_equal(a.loc[a.issue_time==issue,cols].iloc[0],b.loc[b.issue_time==issue,cols].iloc[0])

def test_availability_and_missing_day():
    obs,labels=panel();issue=obs.period_end_utc.iloc[9];obs.loc[obs.period_end_utc==issue,'available_at_utc']=issue+pd.Timedelta(hours=1)
    q=pd.DataFrame([{'location_id':'test-only','latitude':20.5,'longitude':85.0,'issue_time':issue}]);f=features(obs,q)
    assert pd.isna(f.rain_lag_1d.iloc[0]);assert pd.isna(f.rain_sum_3d.iloc[0]);assert f.usable_history.iloc[0]
    obs=obs[obs.period_end_utc!=issue-pd.Timedelta(days=1)];f=features(obs,q);assert pd.isna(f.rain_lag_2d.iloc[0])

def test_missing_target_never_imputed():
    obs,labels=panel();labels.loc[20,'rainfall_mm']=np.nan;a=supervised(obs,labels);assert labels.period_end_utc.iloc[20] not in a.target_end.values or not (a.target_end==labels.period_end_utc.iloc[20]).any()

def test_chronological_split():
    obs,labels=panel();p=supervised(obs,labels);a,b,c=split(p,'2020-02-10T03:00Z','2020-03-20T03:00Z');assert a.target_end.max()<=b.issue_time.min();assert b.target_end.max()<=c.issue_time.min();assert set(a.issue_time).isdisjoint(c.issue_time)

def test_fit_models_smoke():
    obs,labels=panel();p=supervised(obs,labels);a,b,c=split(p,'2020-02-10T03:00Z','2020-03-20T03:00Z');cols=feature_columns(a);clf,reg,cn,rn,cm,rm,_,_=fit_models(a,b,cols);pred=clf.predict_proba(c[cols])[:,1];assert len(pred)==len(c);assert 'csi' in classify_metrics(c.target_heavy,pred,cm[cn]['threshold']);assert 'rmse_mm' in reg_metrics(c.target_mm,reg.predict(c[cols]));assert set(cm)=={'dummy','logistic','random_forest','xgboost'}

def test_reject_demo_and_duplicate(tmp_path):
    p=tmp_path/'demo.csv';fixture().to_csv(p,index=False);m=tmp_path/'meta.json';m.write_text('{}')
    with pytest.raises(ValueError,match='Demo'):load_verified(p,m,'observations')
    with pytest.raises(ValueError,match='Duplicate'):validate(pd.concat([fixture(),fixture().iloc[:1]]),'observations')

def test_provenance_gate(tmp_path):
    p=tmp_path/'obs.csv';fixture().to_csv(p,index=False);m=tmp_path/'meta.json';m.write_text(json.dumps({'sha256':sha(p),'synthetic':True}))
    with pytest.raises(ValueError):load_verified(p,m,'observations')

def test_untrained_inference_block():
    from src.ml.predict import predict
    with pytest.raises(ValueError,match='not trained'):predict('not-present','not-present','2020-01-01T03:00Z')

def test_training_persistence_and_inference_fixture(tmp_path,monkeypatch):
    # Test-only mock of the provenance boundary; no fabricated observation artifacts shipped.
    from types import SimpleNamespace
    import src.ml.train_model as train_mod
    import src.ml.predict as pred_mod
    obs,labels=panel();meta={'source_name':'TEST FIXTURE ONLY','data_kind':'test_fixture','window':'test','units':{},'resolution':'test'}
    def fake_loader(path,manifest,role):return (obs if role=='observations' else labels),meta
    monkeypatch.setattr(train_mod,'load_verified',fake_loader);monkeypatch.setattr(pred_mod,'load_verified',fake_loader)
    args=SimpleNamespace(observations='test',observation_manifest='test',labels='test',label_manifest='test',heavy_threshold=64.5,val_start='2020-02-10T03:00Z',test_start='2020-03-20T03:00Z',output=str(tmp_path))
    m=train_mod.run(args);assert m['partitions']['test']['n']>0
    p=pred_mod.predict('test','test','2020-04-01T03:00Z',tmp_path);assert len(p)==1 and p.predicted_mm.iloc[0]>=0
    with pytest.raises(ValueError,match='in-sample'):pred_mod.predict('test','test','2020-01-10T03:00Z',tmp_path)
