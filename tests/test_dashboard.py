import pytest

def test_dashboard_startup():
    pytest.importorskip('streamlit')
    pytest.importorskip('streamlit_folium')
    from streamlit.testing.v1 import AppTest
    a=AppTest.from_file('app.py').run(timeout=30)
    assert not a.exception
