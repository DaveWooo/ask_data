"""Deterministic CRM attribution, funnel bottleneck, and OLS revenue forecast operators."""

from __future__ import annotations

import math
from typing import Any

DEFAULT_SEGMENTS = [
    {"segment": "信息流投放", "won_a": 10, "total_a": 42, "won_b": 7, "total_b": 54},
    {"segment": "直销二部谈判", "won_a": 12, "total_a": 34, "won_b": 6, "total_b": 28},
    {"segment": "老客转介绍", "won_a": 11, "total_a": 24, "won_b": 12, "total_b": 23},
    {"segment": "行业峰会", "won_a": 9, "total_a": 25, "won_b": 9, "total_b": 20},
    {"segment": "官网自然流量", "won_a": 7, "total_a": 26, "won_b": 6, "total_b": 17},
]

DEFAULT_HISTORY = [
    {"label": "W45", "actual": 290.0},
    {"label": "W46", "actual": 312.0},
    {"label": "W47", "actual": 305.0},
    {"label": "W48", "actual": 326.0},
]


def decompose_metric_change(records: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Exact Shapley / Midpoint Mix-Rate decomposition."""
    rows = records if records is not None else DEFAULT_SEGMENTS
    total_a = sum(r["total_a"] for r in rows)
    total_b = sum(r["total_b"] for r in rows)
    won_a = sum(r["won_a"] for r in rows)
    won_b = sum(r["won_b"] for r in rows)

    ra = won_a / total_a if total_a > 0 else 0.0
    rb = won_b / total_b if total_b > 0 else 0.0
    total_delta_pt = 100.0 * (rb - ra)

    drivers: list[dict[str, Any]] = []
    for r in rows:
        wa = r["total_a"] / total_a if total_a > 0 else 0.0
        wb = r["total_b"] / total_b if total_b > 0 else 0.0
        r_a = r["won_a"] / r["total_a"] if r["total_a"] > 0 else 0.0
        r_b = r["won_b"] / r["total_b"] if r["total_b"] > 0 else 0.0

        mix_pt = 100.0 * (wb - wa) * ((r_a + r_b - (ra + rb)) / 2.0)
        rate_pt = 100.0 * ((wa + wb) / 2.0) * (r_b - r_a)
        drivers.append(
            {
                "segment": r["segment"],
                "mix_effect_pt": mix_pt,
                "rate_effect_pt": rate_pt,
                "contribution_pt": mix_pt + rate_pt,
            }
        )

    drivers.sort(key=lambda d: abs(d["contribution_pt"]), reverse=True)
    return {
        "rate_a_pct": round(ra * 100.0, 2),
        "rate_b_pct": round(rb * 100.0, 2),
        "total_delta_pt": total_delta_pt,
        "drivers": drivers,
        "zero_raw_rows_exposed": True,
    }


def forecast_pipeline_revenue(
    history: list[dict[str, Any]] | None = None,
    horizon: int = 4,
) -> dict[str, Any]:
    """OLS linear regression forecast with 80% confidence interval."""
    rows = history if history is not None else DEFAULT_HISTORY
    n = len(rows)
    if n == 0:
        return {"history": [], "forecasts": [], "slope": 0.0, "confidence_level": "80%"}

    xs = [float(i + 1) for i in range(n)]
    ys = [float(r["actual"]) for r in rows]
    mean_x = sum(xs) / n
    mean_y = sum(ys) / n
    den = sum((x - mean_x) ** 2 for x in xs)
    slope = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys)) / den if den else 0.0
    intercept = mean_y - slope * mean_x

    sse = sum((y - (intercept + slope * x)) ** 2 for x, y in zip(xs, ys))
    std_err = math.sqrt(sse / (n - 2)) if n > 2 else max(10.0, abs(mean_y) * 0.05)
    z80 = 1.2816

    forecasts = []
    for k in range(max(1, horizon)):
        t = float(n + k + 1)
        point = intercept + slope * t
        margin = z80 * std_err * math.sqrt(1.0 + (k + 1) * 0.25)
        forecasts.append(
            {
                "label": f"T+{k + 1}*",
                "point": round(point, 2),
                "lower": round(max(0.0, point - margin), 2),
                "upper": round(point + margin, 2),
            }
        )

    return {
        "history": rows,
        "forecasts": forecasts,
        "slope": round(slope, 2),
        "confidence_level": "80%",
    }


DEFAULT_FUNNEL_STAGES = [
    {"stage": "线索创建", "count": 480, "avg_days": 1.2, "target_conv_pct": 100.0},
    {"stage": "有效线索 MQL", "count": 328, "avg_days": 4.5, "target_conv_pct": 65.0},
    {"stage": "商机立项 SQL", "count": 142, "avg_days": 9.8, "target_conv_pct": 45.0},
    {"stage": "商务谈判", "count": 88, "avg_days": 22.4, "target_conv_pct": 62.0},
    {"stage": "赢单签约", "count": 40, "avg_days": 8.6, "target_conv_pct": 50.0},
]


def detect_funnel_bottlenecks(stages: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Identify the sharpest conversion drop-off and longest dwell stage."""
    rows = stages if stages is not None else DEFAULT_FUNNEL_STAGES
    out: list[dict[str, Any]] = []
    worst_stage: dict[str, Any] | None = None
    for i, s in enumerate(rows):
        prev_cnt = rows[i - 1]["count"] if i > 0 else s["count"]
        conv = (s["count"] / prev_cnt * 100.0) if prev_cnt > 0 else 0.0
        target = float(s.get("target_conv_pct", 100.0))
        gap = conv - target
        item = {
            "stage": s["stage"],
            "count": int(s["count"]),
            "avg_days": float(s.get("avg_days", 0.0)),
            "conv_from_prev_pct": round(conv, 1),
            "target_conv_pct": round(target, 1),
            "gap_pt": round(gap, 1),
        }
        out.append(item)
        if i > 0 and (worst_stage is None or item["gap_pt"] < worst_stage["gap_pt"]):
            worst_stage = item
    return {
        "stages": out,
        "bottleneck": worst_stage,
        "zero_raw_rows_exposed": True,
    }


FORBIDDEN_IMPORTS = {
    "os",
    "sys",
    "subprocess",
    "socket",
    "shutil",
    "pathlib",
    "urllib",
    "http",
    "ftplib",
    "ctypes",
    "multiprocessing",
    "threading",
    "signal",
    "pty",
    "resource",
    "importlib",
}
FORBIDDEN_CALLS = {"open", "eval", "exec", "__import__", "compile", "input", "breakpoint"}


def validate_sandbox_python_ast(code: str) -> tuple[bool, str | None]:
    """Static AST guard rejecting dangerous imports and dynamic execution calls."""
    import ast

    if not code or not code.strip():
        return False, "Python 代码不能为空"
    if len(code) > 16_000:
        return False, "Python 代码超过 16KB 限制"
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return False, f"Python 语法错误：{exc.msg} (line {exc.lineno})"

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root in FORBIDDEN_IMPORTS:
                    return False, f"沙箱禁止导入模块：{root}"
        elif isinstance(node, ast.ImportFrom):
            root = (node.module or "").split(".")[0]
            if root in FORBIDDEN_IMPORTS:
                return False, f"沙箱禁止导入模块：{root}"
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in FORBIDDEN_CALLS:
                return False, f"沙箱禁止调用函数：{node.func.id}()"
    return True, None


def execute_sandbox_python(
    code: str,
    rows: list[dict[str, Any]] | None = None,
    columns: list[str] | None = None,
    timeout_sec: float = 3.0,
) -> dict[str, Any]:
    """Run user Python analytics script in an isolated subprocess on provided SQL rows."""
    import json
    import subprocess
    import sys
    import time

    safe, err = validate_sandbox_python_ast(code)
    if not safe:
        return {
            "ok": False,
            "code": "SANDBOX_POLICY_BLOCKED",
            "error": err,
            "stdout": "",
            "columns": columns or [],
            "rows": [],
            "latency_ms": 0,
        }

    harness = """
import contextlib, io, json, math, statistics, sys
payload = json.loads(sys.stdin.read() or "{}")
rows = payload.get("rows") or []
columns = payload.get("columns") or (list(rows[0].keys()) if rows else [])
user_code = payload.get("code") or ""
result = None
summary = ""
buf = io.StringIO()
ns = {
    "__builtins__": {
        "len": len, "sum": sum, "min": min, "max": max, "abs": abs, "round": round,
        "sorted": sorted, "list": list, "dict": dict, "set": set, "tuple": tuple,
        "int": int, "float": float, "str": str, "bool": bool, "enumerate": enumerate,
        "zip": zip, "range": range, "any": any, "all": all, "map": map, "filter": filter,
        "print": lambda *a, **kw: print(*a, **kw, file=buf),
        "ValueError": ValueError, "TypeError": TypeError, "KeyError": KeyError, "ZeroDivisionError": ZeroDivisionError,
    },
    "math": math,
    "statistics": statistics,
    "rows": rows,
    "columns": columns,
    "result": result,
    "summary": summary,
}
try:
    with contextlib.redirect_stdout(buf):
        exec(compile(user_code, "<askdata_sandbox>", "exec"), ns, ns)
    out_result = ns.get("result")
    out_summary = str(ns.get("summary") or "")
    out_rows = []
    out_cols = list(columns)
    if isinstance(out_result, list):
        if out_result and isinstance(out_result[0], dict):
            out_cols = list(out_result[0].keys())
            out_rows = out_result[:200]
        else:
            out_cols = ["value"]
            out_rows = [{"value": x} for x in out_result[:200]]
    elif isinstance(out_result, dict):
        out_cols = ["key", "value"]
        out_rows = [{"key": k, "value": v} for k, v in list(out_result.items())[:200]]
    else:
        out_rows = rows[:200]
    sys.stdout.write(json.dumps({
        "ok": True,
        "stdout": buf.getvalue()[:4000],
        "columns": out_cols,
        "rows": out_rows,
        "summary": out_summary[:1000],
    }, ensure_ascii=False, default=str))
except Exception as exc:
    sys.stdout.write(json.dumps({
        "ok": False,
        "code": "SANDBOX_RUNTIME_ERROR",
        "error": f"{type(exc).__name__}: {exc}",
        "stdout": buf.getvalue()[:4000],
        "columns": list(columns),
        "rows": [],
    }, ensure_ascii=False))
"""
    started = time.perf_counter()
    inp = json.dumps({"code": code, "rows": rows or [], "columns": columns or []}, ensure_ascii=False)
    try:
        proc = subprocess.run(
            [sys.executable, "-I", "-c", harness],
            input=inp,
            text=True,
            capture_output=True,
            timeout=min(max(timeout_sec, 0.5), 10.0),
            env={"PYTHONIOENCODING": "utf-8"},
            check=False,
        )
        latency_ms = max(1, int((time.perf_counter() - started) * 1000))
        if proc.stdout.strip():
            data = json.loads(proc.stdout.strip())
            data["latency_ms"] = latency_ms
            return data
        return {
            "ok": False,
            "code": "SANDBOX_NO_OUTPUT",
            "error": (proc.stderr or "沙箱未返回输出").strip()[:400],
            "stdout": "",
            "columns": columns or [],
            "rows": [],
            "latency_ms": latency_ms,
        }
    except subprocess.TimeoutExpired:
        return {
            "ok": False,
            "code": "SANDBOX_TIMEOUT",
            "error": f"Python 沙箱执行超时（>{timeout_sec}s）",
            "stdout": "",
            "columns": columns or [],
            "rows": [],
            "latency_ms": int(timeout_sec * 1000),
        }

