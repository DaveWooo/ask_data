"""FastAPI application exposing AskData CRM ChatBI, SQLGlot gateway, semantic YAML, and sandbox."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from .analytics import (
    decompose_metric_change,
    detect_funnel_bottlenecks,
    execute_sandbox_python,
    forecast_pipeline_revenue,
)
from .security_gateway import (
    Role,
    SecurityGatewayError,
    SqlDialect,
    strip_sensitive_dto,
    transpile_multi_dialect,
)
from .semantic_loader import load_semantic_repository, resolve_metric_for_question

app = FastAPI(
    title="AskData CRM ChatBI API",
    version="0.22.0",
    description="Zero-trust SQLGlot multi-dialect gateway, declarative semantic layer, and isolated Python sandbox.",
)


class AskRequest(BaseModel):
    question: str
    role: Role = "analyst"


class TranspileRequest(BaseModel):
    sql: str
    source_dialect: SqlDialect = "tsql"
    role: Role = "analyst"
    rls_field: str | None = None
    rls_op: str = "="
    rls_values: list[str] | None = None
    require_role_vars: bool = False


class AnalyticsRequest(BaseModel):
    operator: str
    horizon: int = 4
    records: list[dict[str, Any]] | None = None
    stages: list[dict[str, Any]] | None = None
    history: list[dict[str, Any]] | None = None


class SandboxExecuteRequest(BaseModel):
    code: str
    rows: list[dict[str, Any]] | None = None
    columns: list[str] | None = None
    timeout_sec: float = 3.0


@app.get("/health")
def health() -> dict[str, Any]:
    return {"ok": True, "service": "askdata-api", "version": "0.22.0"}


@app.get("/api/semantic/models")
def get_semantic_models() -> dict[str, Any]:
    repo = load_semantic_repository()
    return {
        "ok": True,
        "models": repo["models"],
        "metric_count": len(repo["metrics"]),
        "synonym_count": len(repo["synonyms"]),
        "metrics": [
            {k: v for k, v in m.items() if k != "logical_sql"}
            for m in repo["metrics"]
        ],
    }


@app.post("/api/transpile")
def api_transpile(body: TranspileRequest) -> dict[str, Any]:
    try:
        return transpile_multi_dialect(
            sql=body.sql,
            source_dialect=body.source_dialect,
            role=body.role,
            rls_field=body.rls_field,
            rls_op=body.rls_op,
            rls_values=body.rls_values,
            require_role_vars=body.require_role_vars,
        )
    except SecurityGatewayError as exc:
        status = 403 if exc.code in ("TABLE_NOT_ALLOWED", "COLUMN_DENIED", "MEMBER_ROLE_VARIABLES_MISSING") else 400
        raise HTTPException(status_code=status, detail={"code": exc.code, "error": exc.message}) from exc


@app.post("/api/ask")
def api_ask(body: AskRequest) -> dict[str, Any]:
    repo = load_semantic_repository()
    resolved = resolve_metric_for_question(body.question, repo, role=body.role)
    metric = resolved["metric"]

    if not resolved["is_authorized"] and body.role != "analyst":
        return strip_sensitive_dto(
            {
                "blocked": True,
                "metric_code": metric["code"] if metric else None,
                "summary": f"当前角色（{body.role}）无权查询指标「{metric['name'] if metric else ''}」。",
            },
            body.role,
        )

    attr = decompose_metric_change()
    top = attr["drivers"][0]
    payload: dict[str, Any] = {
        "blocked": False,
        "metric_code": metric["code"] if metric else "opp_win_rate",
        "matched_term": resolved["matched_term"],
        "summary": (
            f"「{metric['name'] if metric else '商机赢单率'}」由 {attr['rate_a_pct']}% "
            f"变动至 {attr['rate_b_pct']}%，最大拖累维度为「{top['segment']}」"
            f"（贡献 {top['contribution_pt']:.2f} pt）。"
        ),
        "sql": metric["logical_sql"] if metric else "",
        "source_table": metric["domain"] if metric else "",
        "debug_meta": {"engine": "fastapi+sqlglot", "privacy_mode": "metadata_only"},
    }
    return strip_sensitive_dto(payload, body.role)


@app.post("/api/analytics/run")
def api_analytics(body: AnalyticsRequest) -> dict[str, Any]:
    if body.operator == "attribution":
        return {
            "ok": True,
            "operator": "attribution",
            "engine": "fastapi-python",
            "result": decompose_metric_change(records=body.records),
        }
    if body.operator == "funnel":
        return {
            "ok": True,
            "operator": "funnel",
            "engine": "fastapi-python",
            "result": detect_funnel_bottlenecks(stages=body.stages),
        }
    if body.operator == "forecast":
        return {
            "ok": True,
            "operator": "forecast",
            "engine": "fastapi-python",
            "result": forecast_pipeline_revenue(history=body.history, horizon=body.horizon),
        }
    raise HTTPException(status_code=400, detail={"error": "Unsupported operator"})


@app.post("/api/sandbox/execute")
def api_sandbox_execute(body: SandboxExecuteRequest) -> dict[str, Any]:
    res = execute_sandbox_python(
        code=body.code,
        rows=body.rows,
        columns=body.columns,
        timeout_sec=body.timeout_sec,
    )
    return {**res, "engine": "fastapi-python"}
