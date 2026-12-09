import asyncio
from datetime import datetime, timezone
import uuid

from app.core.config import get_settings
from app.schemas.sar_processing import (
    PipelineStageStatus,
    SarProcessingJob,
    SarProcessingRequest,
)
from app.services.cfar_detector_service import detect_cfar_candidates
from app.services.grd_retrieval_service import (
    GrdRetrievalError,
    retrieve_grd_measurement,
)
from app.services.sar_preprocessing_service import preprocess_sar_raster
from app.services.sar_storage import get_job_dir, load_job, save_detections, save_job
from app.services.satellite_service import get_sentinel1_observation


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _initial_stages() -> list[PipelineStageStatus]:
    return [
        PipelineStageStatus(key="scene_selected", label="1. Scene selected", status="completed", timestamp=_now_iso()),
        PipelineStageStatus(key="grd_retrieval", label="2. GRD data retrieval", status="pending"),
        PipelineStageStatus(key="preprocessing", label="3. Preprocessing", status="pending"),
        PipelineStageStatus(key="cfar_detection", label="4. Vessel candidate detection", status="pending"),
        PipelineStageStatus(key="georeferencing", label="5. Georeferencing", status="pending"),
        PipelineStageStatus(key="results_ready", label="6. Detection results", status="pending"),
    ]


def _update_stage(
    job: SarProcessingJob,
    key: str,
    status: str,
    detail: str | None = None,
    progress: int | None = None,
) -> None:
    ts = _now_iso()
    for stage in job.stages:
        if stage.key == key:
            stage.status = status  # type: ignore[assignment]
            stage.detail = detail
            stage.timestamp = ts
            job.current_stage = stage.label
            break
    if progress is not None:
        job.progress_percent = progress
    job.updated_at = ts
    save_job(job)


def create_processing_job(request: SarProcessingRequest) -> SarProcessingJob:
    job_id = f"SAR-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
    now = _now_iso()
    job = SarProcessingJob(
        job_id=job_id,
        scene_id=request.scene_id.strip(),
        polarization=request.polarization,
        status="queued",
        progress_percent=10,
        current_stage="1. Scene selected",
        stages=_initial_stages(),
        created_at=now,
        updated_at=now,
        parameters=request.model_dump(),
    )
    save_job(job)
    return job


async def run_sar_processing_job(job_id: str, request: SarProcessingRequest) -> None:
    job = load_job(job_id)
    if job is None:
        return

    settings = get_settings()
    job.status = "running"
    job.updated_at = _now_iso()
    save_job(job)

    try:
        # Stage 1 verification: fetch real CDSE STAC item metadata
        observation = await get_sentinel1_observation(request.scene_id)
        _update_stage(
            job,
            "scene_selected",
            "completed",
            detail=f"{observation.mission} ({observation.acquired_at})",
            progress=15,
        )

        # Stage 2: GRD data retrieval
        _update_stage(
            job,
            "grd_retrieval",
            "running",
            detail=f"Locating {request.polarization} GRD measurement GeoTIFF...",
            progress=22,
        )

        def _on_progress(msg: str) -> None:
            _update_stage(job, "grd_retrieval", "running", detail=msg)

        raster_path, retrieval_method = await retrieve_grd_measurement(
            observation, request.polarization, progress_callback=_on_progress
        )
        _update_stage(
            job,
            "grd_retrieval",
            "completed",
            detail=f"Retrieved {raster_path.name} ({retrieval_method})",
            progress=45,
        )

        # Stage 3: Preprocessing (CPU-bound -> thread pool)
        _update_stage(
            job,
            "preprocessing",
            "running",
            detail="Reading GeoTIFF raster, calibrating dB intensity, masking land/nodata...",
            progress=55,
        )
        job_dir = get_job_dir(job_id)
        preprocessed = await asyncio.to_thread(
            preprocess_sar_raster,
            raster_path,
            request.polarization,
            retrieval_method,
            job_dir,
            request.land_mask_enabled,
        )
        job.raster_metadata = preprocessed.metadata
        _update_stage(
            job,
            "preprocessing",
            "completed",
            detail=f"{preprocessed.metadata.overview_width}x{preprocessed.metadata.overview_height}px ({preprocessed.metadata.crs})",
            progress=70,
        )

        # Stage 4 & 5: 2D CA-CFAR Detection + Georeferencing (CPU-bound -> thread pool)
        _update_stage(
            job,
            "cfar_detection",
            "running",
            detail=f"Running 2D CA-CFAR (k={request.threshold_sigma}, guard={request.guard_radius}, train={request.training_radius})...",
            progress=80,
        )
        detections, geojson = await asyncio.to_thread(
            detect_cfar_candidates,
            preprocessed,
            request,
            observation.geometry,
        )
        _update_stage(
            job,
            "cfar_detection",
            "completed",
            detail=f"Grouped {len(detections)} radar target candidate(s)",
            progress=90,
        )

        _update_stage(
            job,
            "georeferencing",
            "completed",
            detail=f"Converted {len(detections)} candidate(s) to EPSG:4326 GeoJSON",
            progress=95,
        )

        # Stage 6: Persist results
        save_detections(job_id, detections, geojson)
        prefix = settings.api_prefix
        job.detections_count = len(detections)
        job.original_image_url = f"{prefix}/satellite/jobs/{job_id}/images/original"
        job.processed_image_url = f"{prefix}/satellite/jobs/{job_id}/images/processed"
        job.geojson_url = f"{prefix}/satellite/jobs/{job_id}/geojson"
        job.status = "completed"
        job.completed_at = _now_iso()
        _update_stage(
            job,
            "results_ready",
            "completed",
            detail=f"{len(detections)} potential vessel target candidate(s) ready",
            progress=100,
        )

    except GrdRetrievalError as exc:
        job.status = "failed"
        job.error_message = exc.message
        if exc.auth_required:
            job.auth_required_reason = exc.message
        _update_stage(job, "grd_retrieval", "failed", detail=exc.message, progress=25)
    except Exception as exc:
        job.status = "failed"
        job.error_message = str(exc)
        failed_key = "preprocessing"
        for st in job.stages:
            if st.status == "running":
                failed_key = st.key
                break
        _update_stage(job, failed_key, "failed", detail=str(exc))
