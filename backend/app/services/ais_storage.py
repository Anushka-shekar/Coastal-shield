import json
from pathlib import Path
from typing import Any, Optional

from app.core.config import get_settings
from app.schemas.ais import AisFetchResponse, CorrelationResult


def _ais_batches_dir() -> Path:
    path = Path(get_settings().satellite_data_dir) / "ais"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _correlations_dir() -> Path:
    path = Path(get_settings().satellite_data_dir) / "correlations"
    path.mkdir(parents=True, exist_ok=True)
    return path


def save_ais_batch(batch: AisFetchResponse) -> None:
    target = _ais_batches_dir() / f"{batch.batch_id}.json"
    target.write_text(batch.model_dump_json(indent=2), encoding="utf-8")


def load_ais_batch(batch_id: str) -> Optional[AisFetchResponse]:
    target = _ais_batches_dir() / f"{batch_id}.json"
    if not target.exists():
        return None
    return AisFetchResponse.model_validate_json(target.read_text(encoding="utf-8"))


def list_ais_batches() -> list[AisFetchResponse]:
    root = _ais_batches_dir()
    batches: list[AisFetchResponse] = []
    for f in root.glob("*.json"):
        try:
            batches.append(AisFetchResponse.model_validate_json(f.read_text(encoding="utf-8")))
        except Exception:
            continue
    batches.sort(key=lambda b: b.retrieved_at, reverse=True)
    return batches


def _migrate_legacy_correlation_payload(raw: dict[str, Any]) -> dict[str, Any]:
    """Normalize earlier Phase 5 correlation statuses cleanly on read."""
    summary = raw.get("summary")
    if isinstance(summary, dict) and "unmatched" in summary and "unmatched_with_ais_coverage" not in summary:
        summary["unmatched_with_ais_coverage"] = summary.pop("unmatched")
    for target in raw.get("targets", []):
        if isinstance(target, dict) and target.get("status") == "UNMATCHED":
            target["status"] = "UNMATCHED_WITH_AIS_COVERAGE"
    return raw


def save_correlation(result: CorrelationResult) -> None:
    target = _correlations_dir() / f"{result.correlation_id}.json"
    target.write_text(result.model_dump_json(indent=2), encoding="utf-8")


def load_correlation(correlation_id: str) -> Optional[CorrelationResult]:
    target = _correlations_dir() / f"{correlation_id}.json"
    if not target.exists():
        return None
    raw = _migrate_legacy_correlation_payload(json.loads(target.read_text(encoding="utf-8")))
    return CorrelationResult.model_validate(raw)


def list_correlations() -> list[CorrelationResult]:
    root = _correlations_dir()
    items: list[CorrelationResult] = []
    for f in root.glob("*.json"):
        try:
            raw = _migrate_legacy_correlation_payload(json.loads(f.read_text(encoding="utf-8")))
            items.append(CorrelationResult.model_validate(raw))
        except Exception:
            continue
    items.sort(key=lambda c: c.created_at, reverse=True)
    return items
