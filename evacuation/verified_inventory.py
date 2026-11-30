"""Shelter lookup gated on an authorized inventory with provenance and review date."""
import json
from pathlib import Path
import pandas as pd
from src.ingestion.validation import sha
from evacuation.safe_places import SafePlaceDatabase

from src.odisha.config import is_in_odisha

def load_inventory(csv,meta):
    m=json.loads(Path(meta).read_text())
    for k in ('source_name','source_url','reviewed_at_utc','license_or_terms','sha256'):
        if not m.get(k):raise ValueError(f'Missing shelter provenance: {k}')
    if m.get('authorized_inventory') is not True or m['sha256']!=sha(csv):raise ValueError('Shelter authorization not established')
    reviewed=pd.Timestamp(m['reviewed_at_utc']);now=pd.Timestamp.now(tz='UTC')
    if reviewed.tzinfo is None or reviewed>now or now-reviewed>pd.Timedelta(days=90):raise ValueError('Inventory review must be within 90 days')
    df=pd.read_csv(csv)
    if not {'name','latitude','longitude','type','capacity','elevation'}.issubset(df.columns) or df.empty:raise ValueError('Invalid shelter schema')
    if not all(is_in_odisha(lat, lon) for lat, lon in zip(df.latitude, df.longitude)):raise ValueError('Shelter outside Odisha bounds')
    return SafePlaceDatabase(str(csv)),m
