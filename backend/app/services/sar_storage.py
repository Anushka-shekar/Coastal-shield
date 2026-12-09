import json
from pathlib import Path
from typing import Any, Optional

from app.core.config import get_settings
from app.schemas.sar_processing import RadarTargetCandidate, SarProcessingJob


def get_satellite_data_root() -> Path:
    root = Path(get_settings().satellite_data_dir)
    root.mkdir(parents=True, exist_ok=True)
    return root


def get_scene_dir(scene_id: str) -> Path:
    scene_dir = get_satellite_data_root() / "scenes" / scene_id
    scene_dir.mkdir(parents=True, exist_ok=True)
    return scene_dir


def get_job_dir(job_id: str) -> Path:
    job_dir = get_satellite_data_root() / "jobs" / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    return job_dir


def save_job(job: SarProcessingJob) -> None:
    job_file = get_job_dir(job.job_id) / "job.json"
    job_file.write_text(job.model_dump_json(indent=2), encoding="utf-8")


def load_job(job_id: str) -> Optional[SarProcessingJob]:
    job_file = get_job_dir(job_id) / "job.json"
    if not job_file.exists():
        return None
    return SarProcessingJob.model_validate_json(job_file.read_text(encoding="utf-8"))


def list_all_jobs() -> list[SarProcessingJob]:
    jobs_root = get_satellite_data_root() / "jobs"
    if not jobs_root.exists():
        return []
    jobs: list[SarProcessingJob] = []
    for entry in jobs_root.iterdir():
        job_file = entry / "job.json"
        if entry.is_dir() and job_file.exists():
            try:
                jobs.append(
                    SarProcessingJob.model_validate_json(
                        job_file.read_text(encoding="utf-8")
                    )
                )
            except Exception:
                continue
    jobs.sort(key=lambda j: j.created_at, reverse=True)
    return jobs


def save_detections(
    job_id: str,
    detections: list[RadarTargetCandidate],
    geojson: dict[str, Any],
) -> None:
    job_dir = get_job_dir(job_id)
    det_payload = [d.model_dump() for d in detections]
    (job_dir / "detections.json").write_text(
        json.dumps(det_payload, indent=2), encoding="utf-8"
    )
    (job_dir / "detections.geojson").write_text(
        json.dumps(geojson, indent=2), encoding="utf-8"
    )


def load_detections(job_id: str) -> list[RadarTargetCandidate]:
    det_file = get_job_dir(job_id) / "detections.json"
    if not det_file.exists():
        return []
    raw = json.loads(det_file.read_text(encoding="utf-8"))
    return [RadarTargetCandidate.model_validate(item) for item in raw]


def load_geojson(job_id: str) -> Optional[dict[str, Any]]:
    geo_file = get_job_dir(job_id) / "detections.geojson"
    if not geo_file.exists():
        return None
    return json.loads(geo_file.read_text(encoding="utf-8"))
