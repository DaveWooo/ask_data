import pytest

from askdata_api.security_gateway import (
    SecurityGatewayError,
    mask_email,
    mask_phone,
    strip_sensitive_dto,
    transpile_multi_dialect,
)


def test_blocks_ddl_multi_statement_and_system_tables() -> None:
    with pytest.raises(SecurityGatewayError) as exc1:
        transpile_multi_dialect("DROP TABLE dws_crm_opp_funnel_wide;")
    assert exc1.value.code == "NON_SELECT_BLOCKED"

    with pytest.raises(SecurityGatewayError) as exc2:
        transpile_multi_dialect("SELECT 1; DELETE FROM dws_crm_opp_funnel_wide;")
    assert exc2.value.code == "MULTI_STATEMENT_BLOCKED"

    with pytest.raises(SecurityGatewayError) as exc3:
        transpile_multi_dialect("SELECT name FROM sys.tables;")
    assert exc3.value.code == "SYSTEM_TABLE_BLOCKED"


def test_table_allowlist_and_column_deny_rules() -> None:
    with pytest.raises(SecurityGatewayError) as exc_tbl:
        transpile_multi_dialect("SELECT * FROM ods_crm_raw_deals;", role="management")
    assert exc_tbl.value.code == "TABLE_NOT_ALLOWED"

    with pytest.raises(SecurityGatewayError) as exc_col:
        transpile_multi_dialect("SELECT impl_cost FROM dws_crm_opp_funnel_wide;", role="management")
    assert exc_col.value.code == "COLUMN_DENIED"

    res_analyst = transpile_multi_dialect("SELECT impl_cost FROM ods_crm_raw_deals;", role="analyst")
    assert res_analyst["ok"] is True


def test_missing_role_variables_blocked() -> None:
    with pytest.raises(SecurityGatewayError) as exc:
        transpile_multi_dialect(
            "SELECT opp_id FROM dws_crm_opp_funnel_wide;",
            role="management",
            rls_field="region_code",
            rls_values=[],
            require_role_vars=True,
        )
    assert exc.value.code == "MEMBER_ROLE_VARIABLES_MISSING"


def test_sqlglot_multi_dialect_and_parenthesized_rls() -> None:
    sql = (
        "SELECT channel_name, COUNT(CASE WHEN stage_code = '5' THEN 1 END) "
        "/ NULLIF(COUNT(*), 0) AS win_rate "
        "FROM dws_crm_opp_funnel_wide "
        "WHERE is_test = 0 OR is_won = 1 "
        "GROUP BY channel_name;"
    )
    res = transpile_multi_dialect(
        sql,
        source_dialect="tsql",
        role="management",
        rls_field="region_code",
        rls_op="IN",
        rls_values=["CN_EAST"],
    )
    assert res["ok"] is True
    assert res["ast_checks"]["engine"] == "sqlglot"

    tsql = res["dialects"]["tsql"]
    assert "TOP 1000" in tsql
    assert "CAST(" in tsql
    assert "OR" in tsql and "region_code" in tsql

    mysql = res["dialects"]["mysql"]
    assert "LIMIT 1000" in mysql
    assert "`crm_dw`.`dws_crm_opp_funnel_wide`" in mysql

    dbx = res["dialects"]["databricks"]
    assert "`crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide`" in dbx


def test_pii_masking_and_dto_stripping() -> None:
    assert mask_phone("13812345678") == "138****5678"
    assert mask_email("zhangsan@corp.com") == "z***n@corp.com"

    raw = {
        "summary": "ok",
        "sql": "SELECT * FROM secret",
        "source_table": "dws_crm_opp_funnel_wide",
        "nested": {"executed_sql": "SELECT 1", "safe": True},
    }
    mgmt = strip_sensitive_dto(raw, "management")
    assert "sql" not in mgmt
    assert "source_table" not in mgmt
    assert "executed_sql" not in mgmt["nested"]
    assert mgmt["nested"]["safe"] is True

    analyst = strip_sensitive_dto(raw, "analyst")
    assert analyst["sql"] == "SELECT * FROM secret"
