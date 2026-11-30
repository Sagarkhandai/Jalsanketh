import pandas as pd,numpy as np,pytest,requests
from src.forecast_loader import fetch_all,summarize,parse_hourly,VARS
from src.flood_risk import assess
from src.alerts import make_alert
START=pd.Timestamp('2025-08-01T03:00Z')
LOCS=[{'location_id':'a','name':'A','latitude':17.5,'longitude':78.5},{'location_id':'b','name':'B','latitude':18.5,'longitude':79.5}]

def fake(lat,lon):
    t=pd.date_range(START,periods=25,freq='h');return pd.DataFrame({'time':t,'precipitation':np.full(len(t),lat-14)}),START-pd.Timedelta(minutes=1),lat,lon

def test_station_specific_and_alert():
    f,h=fetch_all(LOCS,START,fetcher=fake);assert f.rainfall_mm.tolist()==[84,108];assert h.location_id.nunique()==2;assert make_alert(f.iloc[0].to_dict())['alert_id']!=make_alert(f.iloc[1].to_dict())['alert_id']

def test_missing_forecast_no_cloning():
    def fail(lat,lon):
        if lat>18:raise requests.ConnectionError('fixture')
        return fake(lat,lon)
    f,h=fetch_all(LOCS,START,fetcher=fail);assert f.status.tolist()==['available','unavailable'];assert pd.isna(f.rainfall_mm.iloc[1]);assert len(h)==24

def test_incomplete_window():
    d,*_=fake(17.5,78.5);d.loc[3,'precipitation']=np.nan
    with pytest.raises(ValueError):summarize(d,START)

def test_units_and_range():
    t=pd.date_range(START,periods=2,freq='h').strftime('%Y-%m-%dT%H:%M').tolist();h={'time':t,'precipitation':[1,2],'temperature_2m':[25,25],'relative_humidity_2m':[80,80],'surface_pressure':[950,950],'wind_speed_10m':[4,4],'wind_direction_10m':[90,90]};p={'latitude':17.5,'longitude':78.5,'utc_offset_seconds':0,'hourly_units':VARS.copy(),'hourly':h};assert len(parse_hourly(p,17.5,78.5))==2;p['hourly_units']['precipitation']='inch'
    with pytest.raises(ValueError):parse_hourly(p,17.5,78.5)

def test_risk_separation_and_bounds():
    assert assess(100)['decision_support_index'] is None;assert assess(100)['terrain_susceptibility_index'] is None;assert assess(999,0,0,1)['decision_support_index']==100;assert assess(0,20,20,0)['decision_support_index']==0;assert assess(None,0,0,1)['rainfall_hazard_index'] is None
    with pytest.raises(ValueError):assess(-1)

def test_missing_alert():
    assert make_alert({'rainfall_mm':None,'status':'unavailable'}) is None

def test_odisha_map_bounds():
    import folium
    from src.map import create_flood_risk_map
    m=create_flood_risk_map([{'name':'Cuttack','latitude':20.56,'longitude':85.99,'predicted_mm':12.0},{'name':'Outside','latitude':17.38,'longitude':78.48,'predicted_mm':99.0}])
    assert isinstance(m, folium.Map)
    circle_markers=[c for c in m._children.values() if isinstance(c, folium.CircleMarker)]
    assert len(circle_markers)==1

def test_shelter_gate(tmp_path):
    import json
    from evacuation.verified_inventory import load_inventory
    from src.ingestion.validation import sha
    p=tmp_path/'shelters.csv';p.write_text('name,latitude,longitude,type,capacity,elevation\nTEST ONLY,20.3,85.8,Test,1,50\n');meta=tmp_path/'meta.json';meta.write_text(json.dumps({'source_name':'test fixture','source_url':'test','reviewed_at_utc':pd.Timestamp.now(tz='UTC').isoformat(),'license_or_terms':'test','sha256':sha(p),'authorized_inventory':False}));
    with pytest.raises(ValueError):load_inventory(p,meta)

def test_rainfall_categories():
    from src.alerts import rainfall_category
    assert rainfall_category(64.5)=='Heavy'
    assert rainfall_category(115.5)=='Heavy'
    assert rainfall_category(115.6)=='Very heavy'
    assert rainfall_category(204.5)=='Extremely heavy'
