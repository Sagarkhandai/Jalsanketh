"""Automated API integration tests for JAL-SANKETH 2.0 FastAPI backend."""
from fastapi.testclient import TestClient
from backend.main import app

client = TestClient(app)


def test_health_and_odisha_config():
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["region"] == "Odisha"
    assert body["stations_count"] == 24
    assert body["supervised_rows"] == 4759
    assert body["test_rows"] == 1136


def test_stations_within_odisha_bounds():
    res = client.get("/api/stations")
    assert res.status_code == 200
    stations = res.json()["stations"]
    assert len(stations) == 24
    assert all(17.7 <= s["latitude"] <= 22.65 and 81.25 <= s["longitude"] <= 87.55 for s in stations)


def test_replay_dashboard_and_missing_date():
    res = client.get("/api/dashboard/summary?mode=replay&date=2025-09-03")
    assert res.status_code == 200
    body = res.json()
    assert body["kpis"]["total_stations"] == 24
    assert body["kpis"]["heavy_observed_events"] == 1
    assert client.get("/api/dashboard/summary?mode=replay&date=1999-01-01").status_code == 404


def test_ml_metrics_and_inference():
    m = client.get("/api/models/metrics")
    assert m.status_code == 200
    body = m.json()
    assert len(body["feature_importances"]) == 26
    assert len(body["roc_curve"]) > 2
    assert len(body["pr_curve"]) > 2

    p = client.post("/api/predict", json={"mode": "replay", "issue_date": "2025-09-03", "station_id": "OD012"})
    assert p.status_code == 200
    preds = p.json()["predictions"]
    assert len(preds) == 1
    assert preds[0]["location_id"] == "OD012"


def test_historical_hydrology_datasets_resources():
    h = client.get("/api/historical?station_id=OD012")
    assert h.status_code == 200
    assert h.json()["summary"]["imd_station_days"] == 365

    hy = client.get("/api/hydrology")
    assert hy.status_code == 200
    assert hy.json()["terrain_verified"] is False
    assert hy.json()["river_discharge"]["station_count"] == 42

    ds = client.get("/api/datasets")
    assert ds.status_code == 200
    assert len(ds.json()["datasets"]) >= 4

    r = client.get("/api/resources")
    assert r.status_code == 200
    assert r.json()["shelter_inventory_status"] == "unavailable"


def test_simulate_and_alerts():
    sim = client.post(
        "/api/simulate",
        json={"rainfall_mm": 90, "hand_m": 2.0, "slope_deg": 3.0, "impervious_fraction": 0.6},
    )
    assert sim.status_code == 200
    assert sim.json()["hypothetical"] is True
    assert sim.json()["result"]["decision_support_index"] is not None

    alerts = client.get("/api/alerts?mode=replay&date=2025-09-03")
    assert alerts.status_code == 200
    assert len(alerts.json()["advisories"]) == 1

    issued = client.post(
        "/api/alerts/issue",
        json={"title": "Test Watch", "region": "Cuttack", "severity": "Moderate", "summary": "Test advisory persistence"},
    )
    assert issued.status_code == 200
    assert issued.json()["status"] == "issued"
