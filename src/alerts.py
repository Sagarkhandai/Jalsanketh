"""Prototype-only weather advisory, not official emergency messaging."""
import hashlib
import pandas as pd

def rainfall_category(mm):
    if mm is None or pd.isna(mm):return 'Unavailable'
    if mm>=204.5:return 'Extremely heavy'
    if mm>=115.6:return 'Very heavy'
    if mm>=64.5:return 'Heavy'
    if mm>=15.6:return 'Moderate'
    if mm>=2.5:return 'Light'
    if mm>=.1:return 'Very light'
    return 'Dry / trace'

def make_alert(record):
    mm=record.get('rainfall_mm')
    if mm is None or pd.isna(mm) or mm<64.5 or record.get('status')!='available':return None
    start,end=record['window_start'],record['window_end'];issued=record['retrieved_at']
    key=f"{record['location_id']}|{start}|{end}|rainfall"
    return {'alert_id':hashlib.sha256(key.encode()).hexdigest()[:24],'location':record['name'],'issued_at':str(issued),'valid_from':str(start),'valid_to':str(end),'lead_hours':round((start-issued).total_seconds()/3600,2),'severity':rainfall_category(mm),'rainfall_mm':mm,'trigger':'NWP 24h rainfall ≥ 64.5 mm (prototype threshold)','precaution':'Monitor official IMD and district authority advisories; avoid entering flooded areas.','status':'Prototype advisory — not an official warning'}
