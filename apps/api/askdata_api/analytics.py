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
