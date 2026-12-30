"""Declarative YAML semantic layer loader with Pre-RAG role hard-filtering."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

from .security_gateway import Role


def resolve_semantic_dir(custom_dir: str | Path | None = None) -> Path:
    candidates: list[Path] = []
    if custom_dir:
        candidates.append(Path(custom_dir))
    repo_root = Path(__file__).resolve().parents[3]
    candidates.append(repo_root / "semantic_models" / "crm")
    candidates.append(Path.cwd() / "semantic_models" / "crm")

    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    raise FileNotFoundError(f"semantic_models/crm directory not found in: {candidates}")


def load_semantic_repository(custom_dir: str | Path | None = None) -> dict[str, Any]:
    base_dir = resolve_semantic_dir(custom_dir)
    models: list[str] = []
    metrics: list[dict[str, Any]] = []
    synonyms: dict[str, str] = {}
    enums: dict[str, dict[str, str]] = {}

    for yaml_path in sorted(base_dir.glob("*.yaml")):
        data = yaml.safe_load(yaml_path.read_text(encoding="utf-8")) or {}
        if yaml_path.name in ("glossary.yaml", "glossary.yml"):
            synonyms = data.get("synonyms", {}) or {}
            enums = data.get("enums", {}) or {}
            continue
        model_name = data.get("model")
        if not model_name:
            continue
        models.append(model_name)
        for entry in data.get("metrics", []) or []:
            defaults = entry.get("release_defaults", {}) or {}
            metrics.append(
                {
                    "code": entry["code"],
                    "name": entry["name"],
                    "domain": model_name,
                    "owner": entry.get("owner", "林致远"),
                    "definition": entry["business_definition"],
                    "logical_sql": entry["logical_sql"],
                    "status": defaults.get("status", "draft"),
                    "visible_to_management": bool(defaults.get("visible_to_management", False)),
                    "visible_to_execution": bool(defaults.get("visible_to_execution", False)),
                }
            )

    return {
        "models": models,
        "metrics": metrics,
        "synonyms": synonyms,
        "enums": enums,
    }


def is_metric_visible(metric: dict[str, Any] | None, role: Role) -> bool:
    if not metric:
        return False
    if role == "analyst":
        return True
    if metric.get("status") != "published":
        return False
    if role == "management":
        return bool(metric.get("visible_to_management"))
    return bool(metric.get("visible_to_execution"))


def resolve_metric_for_question(
    question: str,
    repo: dict[str, Any],
    role: Role = "analyst",
) -> dict[str, Any]:
    q = (question or "").strip()
    q_lower = q.lower()
    metrics: list[dict[str, Any]] = repo.get("metrics", [])
    synonyms: dict[str, str] = repo.get("synonyms", {})

    matched: dict[str, Any] | None = None
    matched_term: str | None = None

    for term, code in sorted(synonyms.items(), key=lambda kv: len(kv[0]), reverse=True):
        if term.lower() in q_lower:
            candidate = next((m for m in metrics if m["code"] == code), None)
            if candidate:
                matched = candidate
                matched_term = term
                break

    if matched is None:
        for m in metrics:
            if m["name"] in q or m["code"].lower() in q_lower:
                matched = m
                matched_term = m["name"]
                break

    if matched is None:
        matched = next((m for m in metrics if m["code"] == "opp_win_rate"), metrics[0] if metrics else None)

    return {
        "metric": matched,
        "matched_term": matched_term,
        "is_authorized": is_metric_visible(matched, role),
    }
