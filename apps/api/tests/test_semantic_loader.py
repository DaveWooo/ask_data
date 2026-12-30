from askdata_api.semantic_loader import load_semantic_repository, resolve_metric_for_question


def test_loads_all_four_crm_models_and_glossary() -> None:
    repo = load_semantic_repository()
    assert "opp_funnel" in repo["models"]
    assert "lead_conversion" in repo["models"]
    assert "customer_lifecycle" in repo["models"]
    assert "sales_activity" in repo["models"]
    assert len(repo["metrics"]) >= 15
    assert repo["synonyms"]["成交率"] == "opp_win_rate"
    assert repo["synonyms"]["首响"] == "avg_first_response_hours"


def test_prerag_role_hard_filtering_with_synonyms() -> None:
    repo = load_semantic_repository()

    r_mgmt = resolve_metric_for_question("华东上月成交率如何", repo, role="management")
    assert r_mgmt["metric"]["code"] == "opp_win_rate"
    assert r_mgmt["is_authorized"] is True

    r_exec = resolve_metric_for_question("华东上月成交率如何", repo, role="execution")
    assert r_exec["metric"]["code"] == "opp_win_rate"
    assert r_exec["is_authorized"] is False

    r_draft = resolve_metric_for_question("销售毛利排行", repo, role="management")
    assert r_draft["metric"]["code"] == "sales_gross_margin"
    assert r_draft["is_authorized"] is False

    r_analyst = resolve_metric_for_question("销售毛利排行", repo, role="analyst")
    assert r_analyst["is_authorized"] is True
