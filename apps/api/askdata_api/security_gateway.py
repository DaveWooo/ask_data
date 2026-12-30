"""Four-level zero-trust SQLGlot multi-dialect security gateway for AskData CRM."""

from __future__ import annotations

import re
from typing import Any, Literal

import sqlglot
from sqlglot import exp

Role = Literal["analyst", "management", "execution"]
SqlDialect = Literal["tsql", "mysql", "databricks"]

SYSTEM_TABLE_PREFIXES = ("sys.", "information_schema.", "pg_catalog.", "xp_cmdshell")
DENIED_COLS_BY_ROLE: dict[str, set[str]] = {
    "analyst": set(),
    "management": {"impl_cost", "net_rev"},
    "execution": {"impl_cost", "net_rev", "annual_contract_value"},
}
SENSITIVE_DTO_KEYS = {
    "sql",
    "sqls",
    "generated_sql",
    "generatedSql",
    "executed_sql",
    "executedSql",
    "source_table",
    "sourceTable",
    "table_name",
    "tableName",
    "ast_plan",
    "astPlan",
    "debug_meta",
    "debugMeta",
    "column_lineage",
    "columnLineage",
}


class SecurityGatewayError(ValueError):
    """Structured error raised when SQL fails zero-trust gateway validation."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def parse_and_validate_readonly(sql: str, read_dialect: SqlDialect = "tsql") -> exp.Expression:
    """Parse SQL via SQLGlot AST and enforce single read-only SELECT / WITH SELECT."""
    raw = (sql or "").strip()
    if not raw:
        raise SecurityGatewayError("EMPTY_SQL", "SQL 语句不能为空")

    lowered = raw.lower()
    if any(tok in lowered for tok in SYSTEM_TABLE_PREFIXES):
        raise SecurityGatewayError(
            "SYSTEM_TABLE_BLOCKED",
            "安全网关拦截：禁止探测系统元数据表（sys / information_schema / pg_catalog）",
        )

    try:
        statements = [s for s in sqlglot.parse(raw, read=read_dialect) if s is not None]
    except Exception as exc:
        raise SecurityGatewayError("PARSE_ERROR", f"SQL 解析失败: {exc}") from exc

    if len(statements) == 0:
        raise SecurityGatewayError("EMPTY_SQL", "SQL 语句不能为空")
    if len(statements) > 1:
        raise SecurityGatewayError("MULTI_STATEMENT_BLOCKED", "安全网关拦截：禁止执行多语句 SQL")

    stmt = statements[0]
    if not isinstance(stmt, (exp.Select, exp.Union)):
        raise SecurityGatewayError(
            "NON_SELECT_BLOCKED",
            "安全网关拦截：仅允许执行单条 SELECT 或 WITH ... SELECT 只读查询",
        )

    return stmt


def validate_table_and_column_policy(stmt: exp.Expression, role: Role = "analyst") -> None:
    """Enforce DWS wide-table allowlist and column-level deny rules for non-analyst roles."""
    if role == "analyst":
        return

    cte_names = {
        cte.alias_or_name.lower() for cte in stmt.find_all(exp.CTE) if cte.alias_or_name
    }
    for tbl in stmt.find_all(exp.Table):
        name = (tbl.name or "").lower()
        if not name or name in cte_names:
            continue
        if not name.startswith("dws_crm_"):
            raise SecurityGatewayError(
                "TABLE_NOT_ALLOWED",
                f"表白名单拦截：当前角色不允许访问非 DWS 宽表「{name}」",
            )

    denied_cols = DENIED_COLS_BY_ROLE.get(role, set())
    for col in stmt.find_all(exp.Column):
        col_name = (col.name or "").lower()
        if col_name in denied_cols:
            raise SecurityGatewayError(
                "COLUMN_DENIED",
                f"列级拦截：当前角色无权访问敏感字段「{col_name}」",
            )


def _rewrite_table_namespace(stmt: exp.Expression, target_dialect: SqlDialect) -> exp.Expression:
    """Rewrite table catalog/db qualifiers for tsql, mysql, and databricks Unity Catalog."""
    cloned = stmt.copy()
    cte_names = {
        cte.alias_or_name.lower() for cte in cloned.find_all(exp.CTE) if cte.alias_or_name
    }
    for tbl in cloned.find_all(exp.Table):
        name = (tbl.name or "").lower()
        if not name or name in cte_names or not name.startswith("dws_crm_"):
            continue
        if target_dialect == "tsql":
            tbl.set("catalog", None)
            tbl.set("db", exp.to_identifier("dbo", quoted=True))
            tbl.set("catalog", exp.to_identifier("crm_dw", quoted=True))
        elif target_dialect == "mysql":
            tbl.set("catalog", None)
            tbl.set("db", exp.to_identifier("crm_dw", quoted=True))
        else:
            tbl.set("catalog", exp.to_identifier("crm_prod", quoted=True))
            tbl.set("db", exp.to_identifier("crm_dw", quoted=True))
    return cloned


def inject_rls(
    stmt: exp.Expression,
    role: Role = "analyst",
    rls_field: str | None = None,
    rls_op: str = "=",
    rls_values: list[str] | None = None,
    require_role_vars: bool = False,
) -> exp.Expression:
    """Inject parenthesized AST WHERE predicate so OR conditions cannot bypass RLS."""
    if require_role_vars and role in ("management", "execution") and not rls_values:
        raise SecurityGatewayError(
            "MEMBER_ROLE_VARIABLES_MISSING",
            "受限角色缺失必要角色变量，已阻断查询",
        )

    if not rls_field or not rls_values:
        return stmt

    cloned = stmt.copy()
    col_expr = exp.column(rls_field.strip())
    op_upper = (rls_op or "=").strip().upper()

    if op_upper == "IN" or len(rls_values) > 1:
        rls_cond: exp.Expression = exp.In(
            this=col_expr,
            expressions=[exp.Literal.string(v.strip()) for v in rls_values if v.strip()],
        )
    else:
        rls_cond = exp.EQ(this=col_expr, expression=exp.Literal.string(rls_values[0].strip()))

    if isinstance(cloned, exp.Select):
        existing_where = cloned.args.get("where")
        if existing_where and existing_where.this is not None:
            combined = exp.and_(exp.paren(existing_where.this), rls_cond)
            cloned.set("where", exp.Where(this=combined))
        else:
            cloned.set("where", exp.Where(this=rls_cond))
    return cloned


def transpile_multi_dialect(
    sql: str,
    source_dialect: SqlDialect = "tsql",
    role: Role = "analyst",
    rls_field: str | None = None,
    rls_op: str = "=",
    rls_values: list[str] | None = None,
    require_role_vars: bool = False,
    default_limit: int = 1000,
) -> dict[str, Any]:
    """Validate, inject RLS, and transpile SQL across tsql, mysql, and databricks."""
    stmt = parse_and_validate_readonly(sql, read_dialect=source_dialect)
    validate_table_and_column_policy(stmt, role=role)
    secured = inject_rls(
        stmt,
        role=role,
        rls_field=rls_field,
        rls_op=rls_op,
        rls_values=rls_values,
        require_role_vars=require_role_vars,
    )

    if isinstance(secured, exp.Select) and secured.args.get("limit") is None:
        secured = secured.limit(default_limit)

    dialects: dict[str, str] = {}
    for target in ("tsql", "mysql", "databricks"):
        rewritten = _rewrite_table_namespace(secured, target)
        rendered = rewritten.sql(dialect=target, identify=True)
        if target == "tsql":
            rendered = re.sub(
                r"(?<!CAST\()(\b(?:COUNT|SUM)\s*\((?:[^()]|\([^()]*\))*\))\s*/\s*(NULLIF\s*\()",
                r"CAST(\1 AS FLOAT) / \2",
                rendered,
                flags=re.IGNORECASE,
            )
        dialects[target] = rendered + ";"

    return {
        "ok": True,
        "dialects": dialects,
        "ast_checks": {
            "read_only": True,
            "table_allowlist": True,
            "rls_injected": bool(rls_field and rls_values),
            "engine": "sqlglot",
        },
    }


def mask_phone(val: str) -> str:
    return re.sub(r"(1[3-9]\d)\d{4}(\d{4})", r"\1****\2", val)


def mask_email(val: str) -> str:
    def _repl(match: re.Match[str]) -> str:
        local, domain = match.group(1), match.group(2)
        if len(local) <= 2:
            return f"{local[0]}***@{domain}"
        return f"{local[0]}***{local[-1]}@{domain}"

    return re.sub(r"([^\s@]+)@([^\s@]+)", _repl, val)


def strip_sensitive_dto(payload: Any, role: Role) -> Any:
    """Recursively strip SQL and internal metadata fields for non-analyst roles."""
    if role == "analyst":
        return payload
    if isinstance(payload, list):
        return [strip_sensitive_dto(item, role) for item in payload]
    if isinstance(payload, dict):
        return {
            k: strip_sensitive_dto(v, role)
            for k, v in payload.items()
            if k not in SENSITIVE_DTO_KEYS
        }
    return payload
