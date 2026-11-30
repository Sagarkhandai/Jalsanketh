"""Odisha command center: historical replay and independent live NWP."""
from pathlib import Path
import json,html
import pandas as pd
import streamlit as st
import plotly.express as px
import plotly.graph_objects as go
import folium
from streamlit_folium import st_folium
from src.forecast_loader import LOCATIONS,fetch_all
from src.flood_risk import assess
from src.alerts import make_alert,rainfall_category
ROOT=Path(__file__).resolve().parent
@st.cache_data
def assets():
 return (json.loads((ROOT/'models/model_metrics.json').read_text()),pd.read_csv(ROOT/'models/test_predictions.csv'),pd.read_csv(ROOT/'data/processed/odisha_imd_daily.csv'),pd.read_csv(ROOT/'data/processed/odisha_stations.csv'))

def main():
 st.set_page_config(page_title='JAL-SANKETH | Odisha',layout='wide',page_icon='🌧️')
 st.title('JAL-SANKETH | Odisha command center');st.caption('SIH26071 • Real-data retrospective research • Not an official warning system')
 m,p,hist,sites=assets(); c=m['classification'];r=m['regression']; dates=sorted(p.issue_date.unique());mode=st.sidebar.radio('Data mode',['Historical ML holdout replay','Live NWP (separate)'])
 date=st.sidebar.selectbox('Historical issue date (08:30 IST)',dates,index=dates.index('2025-09-03') if '2025-09-03' in dates else 0);day=p[p.issue_date==date];st.sidebar.caption('ML scores are uncalibrated. Historical replay is not a current forecast.')
 if mode=='Live NWP (separate)':
  if st.sidebar.button('Fetch independent station forecasts'):
   with st.spinner('Requesting Open-Meteo forecasts…'):st.session_state['forecast'],_=fetch_all()
  fc=st.session_state.get('forecast',pd.DataFrame())
 else:fc=pd.DataFrame()
 a,b,d,e=st.columns(4);a.metric('NWDP station sites',len(sites));b.metric('Evaluated split rows',sum(x['rows'] for x in m['partitions'].values()));d.metric('Holdout MAE',f"{r['test']['mae']:.2f} mm");e.metric('Holdout heavy events',m['partitions']['test']['positive'])
 st.warning('Research limitation: classifier missed the only holdout heavy-rain event. Regression does not beat the constant baseline on MAE. No operational flood predictions.')
 tabs=st.tabs(['Overview','Rainfall forecasts','Station map','Historical & evaluation','Advisories','What-if','Emergency resources'])
 with tabs[0]:
  st.subheader('Evidence and data status');st.write('NWDP station temperature, humidity, wind and solar observations → supervised models → IMD 0.25° grid rainfall labels. No synthetic labels.');st.write(m['limitations']);st.dataframe(pd.DataFrame(m['partitions']).T,use_container_width=True)
 with tabs[1]:
  if mode=='Historical ML holdout replay':
   st.caption('Predictions from persisted model evaluation, valid for the historical next 24 hours. Grid rainfall, not point rainfall.');st.dataframe(day[['Station','District','target_date','predicted_mm','target_mm','score','predicted_heavy']],use_container_width=True)
   st.plotly_chart(px.bar(day,x='Station',y=['predicted_mm','target_mm'],barmode='group',labels={'value':'Rainfall (mm)'}),use_container_width=True)
  elif fc.empty:st.info('Click Fetch independent station forecasts. No offline substitute is generated.')
  else:st.dataframe(fc,use_container_width=True)
 with tabs[2]:
  fmap=folium.Map(location=[20.6,84.7],zoom_start=7,tiles='CartoDB positron');rows=day.set_index('location_id').to_dict('index') if mode.startswith('Historical') else (fc.set_index('location_id').to_dict('index') if not fc.empty else {})
  for s in LOCATIONS:
   rec=rows.get(s['location_id'],{});mm=rec.get('predicted_mm',rec.get('rainfall_mm'));valid=mm is not None and pd.notna(mm);color='red' if valid and mm>=64.5 else 'blue' if valid else 'gray';text=html.escape(s['name'])+(' | %.1f mm'%mm if valid else ' | unavailable');folium.CircleMarker([s['latitude'],s['longitude']],radius=6,color=color,fill=True,tooltip=text).add_to(fmap)
  st_folium(fmap,height=520,use_container_width=True,returned_objects=[]);st.caption('Actual NWDP station coordinates; markers do not represent flood extent. Internet needed for map tiles.')
 with tabs[3]:
  site=st.selectbox('Station',sites.location_id,format_func=lambda x:sites.set_index('location_id').loc[x,'Station']);hp=hist[hist.location_id==site];st.plotly_chart(px.line(hp,x='target_date',y='target_mm',labels={'target_mm':'IMD grid rainfall (mm)'}),use_container_width=True)
  q=p[p.location_id==site];st.plotly_chart(px.line(q,x='target_date',y=['target_mm','predicted_mm']),use_container_width=True)
  st.subheader('Independent chronological holdout');st.json({'classification':c['test'],'regression':r['test'],'constant_mean':r['dummy_test'],'constant_median':r['dummy_median_test']});st.dataframe(pd.DataFrame(c['validation_candidates']).T.drop(columns=['confusion_matrix']),use_container_width=True);st.dataframe(pd.DataFrame(r['validation_candidates']).T)
 with tabs[4]:
  st.warning('Prototype only. Historical replay must not issue current alerts. Consult IMD and Odisha authorities.')
  if mode.startswith('Live') and not fc.empty:
   fresh=fc[fc.window_start>=pd.Timestamp.now(tz='UTC')];alerts=[a for row in fresh.to_dict('records') if (a:=make_alert(row))];st.dataframe(pd.DataFrame(alerts)) if alerts else st.info('No qualifying available advisory; not an all-clear.')
 with tabs[5]:
  st.caption('Hypothetical inputs; no verified terrain is bundled.');rain=st.slider('Rainfall (mm)',0,300,65);terrain=st.checkbox('Enter hypothetical terrain');hand=slope=imp=None
  if terrain:hand=st.slider('HAND (m)',0.,30.,5.);slope=st.slider('Slope (degrees)',0.,45.,5.);imp=st.slider('Impervious fraction',0.,1.,.5)
  st.json(assess(rain,hand,slope,imp));st.caption('Heuristic indices only, not flood probability, depth or extent.')
 with tabs[6]:
  st.info('Verified Odisha shelter inventory not supplied; shelter routing disabled.');st.markdown('[IMD warnings](https://mausam.imd.gov.in/) · [Odisha State Disaster Management Authority](https://www.osdma.org/)')
if __name__=='__main__':main()
