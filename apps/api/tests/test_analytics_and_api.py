from fastapi.testclient import TestClient

from askdata_api.analytics import decompose_metric_change, forecast_pipeline_revenue
from askdata_api.main import app

client = TestClient(app)


def test_shapley_attribution_sum_identity() -> None:
    res = decompose_metric_change()
    total_contrib = sum(d["contribution_pt"] for d in res["drivers"])
    assert res["zero_raw_rows_exposed"] is True
    assert abs(total_contrib - res["total_delta_pt"]) < 1e-6


def test_ols_forecast_confidence_intervals() -> None:
    res = forecast_pipeline_revenue(horizon=4)
    assert len(res["forecasts"]) == 4
    for point in res["forecasts"]:
        assert point["lower"] <= point["point"] <= point["upper"]


def test_fastapi_endpoints_and_role_sql_stripping() -> None:
    r_health = client.get("/health")
    assert r_health.status_code == 200
    assert r_health.json()["ok"] is True

    r_models = client.get("/api/semantic/models")
    assert r_models.status_code == 200
    assert r_models.json()["metric_count"] >= 15

    r_mgmt = client.post("/api/ask", json={"question": "上月成交率如何", "role": "management"})
    assert r_mgmt.status_code == 200
    mgmt_data = r_mgmt.json()
    assert mgmt_data["blocked"] is False
    assert "sql" not in mgmt_data
    assert "source_table" not in mgmt_data
    assert "debug_meta" not in mgmt_data

    r_analyst = client.post("/api/ask", json={"question": "上月成交率如何", "role": "analyst"})
    assert r_analyst.status_code == 200
    assert "sql" in r_analyst.json()

    r_blocked = client.post("/api/ask", json={"question": "查询销售毛利率", "role": "execution"})
    assert r_blocked.status_code == 200
    assert r_blocked.json()["blocked"] is True
    assert "sql" not in r_blocked.json()

    r_bad_sql = client.post("/api/transpile", json={"sql": "DROP TABLE dws_crm_opp_funnel_wide;"})
    assert r_bad_sql.status_code == 400

    r_attr = client.post("/api/analytics/run", json={"operator": "attribution"})
    assert r_attr.status_code == 200
    assert r_attr.json()["ok"] is True
