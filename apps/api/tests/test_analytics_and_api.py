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


def test_funnel_and_custom_rows_analytics() -> None:
    r_funnel = client.post(
        "/api/analytics/run",
        json={
            "operator": "funnel",
            "stages": [
                {"stage": "线索", "count": 100, "avg_days": 1.0, "target_conv_pct": 100.0},
                {"stage": "商机", "count": 30, "avg_days": 12.0, "target_conv_pct": 50.0},
            ],
        },
    )
    assert r_funnel.status_code == 200
    data = r_funnel.json()
    assert data["ok"] is True
    assert data["engine"] == "fastapi-python"
    assert data["result"]["bottleneck"]["stage"] == "商机"

    r_custom = client.post(
        "/api/analytics/run",
        json={
            "operator": "attribution",
            "records": [
                {"segment": "渠道A", "won_a": 10, "total_a": 20, "won_b": 5, "total_b": 20},
                {"segment": "渠道B", "won_a": 5, "total_a": 20, "won_b": 5, "total_b": 20},
            ],
        },
    )
    assert r_custom.status_code == 200
    assert r_custom.json()["result"]["rate_a_pct"] == 37.5
    assert r_custom.json()["result"]["rate_b_pct"] == 25.0


def test_python_sandbox_execution_and_ast_block() -> None:
    r_blocked = client.post(
        "/api/sandbox/execute",
        json={"code": "import os\nprint(os.listdir('.'))", "rows": []},
    )
    assert r_blocked.status_code == 200
    assert r_blocked.json()["ok"] is False
    assert r_blocked.json()["code"] == "SANDBOX_POLICY_BLOCKED"

    r_ok = client.post(
        "/api/sandbox/execute",
        json={
            "code": "total = sum(r['amt'] for r in rows)\nresult = [{'metric': 'total', 'val': total}]\nsummary = f'总计 {total}'",
            "rows": [{"seg": "A", "amt": 120}, {"seg": "B", "amt": 80}],
            "columns": ["seg", "amt"],
        },
    )
    assert r_ok.status_code == 200
    body = r_ok.json()
    assert body["ok"] is True
    assert body["engine"] == "fastapi-python"
    assert body["rows"] == [{"metric": "total", "val": 200}]
    assert body["summary"] == "总计 200"

