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
    inspect_credential_state,
    retrieve_grd_measurement,
)
from app.services.sar_preprocessing_service import (
    RasterValidationError,
    preprocess_sar_raster,
    validate_sar_raster,
)
from app.services.sar_storage import get_job_dir, load_job, save_detections, save_job
from app.services.satellite_service import get_sentinel1_observation


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _initial_stages() -> list[PipelineStageStatus]:
    return [
        PipelineStageStatus(key="catalogue_search", label="1. Catalogue search", status="completed", timestamp=_now_iso()),
        PipelineStageStatus(key="product_selection", label="2. Product selection", status="pending"),
        PipelineStageStatus(key="authentication", label="3. Authentication", status="pending"),
        PipelineStageStatus(key="measurement_retrieval", label="4. Measurement retrieval", status="pending"),
        PipelineStageStatus(key="raster_validation", label="5. Raster validation", status="pending"),
        PipelineStageStatus(key="sar_preprocessing", label="6. SAR preprocessing", status="pending"),
        PipelineStageStatus(key="cfar_detection", label="7. CA-CFAR detection", status="pending"),
        PipelineStageStatus(key="georeferencing", label="8. Georeferencing", status="pending"),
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
        progress_percent=5,
        current_stage="1. Catalogue search",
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
        # Stage 1 & 2: Catalogue lookup & Product/Asset verification
        _update_stage(
            job,
            "product_selection",
            "running",
            detail=f"Verifying CDSE STAC item & {request.polarization} asset...",
            progress=12,
        )
        observation = await get_sentinel1_observation(request.scene_id)
        job.scene_acquired_at = observation.acquired_at
        _update_stage(
            job,
            "catalogue_search",
            "completed",
            detail=f"CDSE STAC v1 ({observation.collection})",
            progress=15,
        )
        _update_stage(
            job,
            "product_selection",
            "completed",
            detail=f"{observation.mission} · Bands {', '.join(observation.polarizations) or request.polarization}",
            progress=22,
        )

        # Stage 3: Authentication inspection
        creds = inspect_credential_state()
        if creds["has_oauth"] and creds["has_s3"]:
            auth_detail = "CDSE OAuth2 + S3 credentials configured"
        elif creds["has_oauth"]:
            auth_detail = "CDSE OAuth2 credentials configured"
        elif creds["has_s3"]:
            auth_detail = "CDSE S3 credentials configured"
        elif creds["allow_open_archive_fallback"]:
            auth_detail = "CDSE env not set — checking local cache & public ESA Sentinel-1 COG archive"
        else:
            auth_detail = "Missing CDSE credentials"

        _update_stage(
            job,
            "authentication",
            "completed" if (creds["has_oauth"] or creds["has_s3"] or creds["allow_open_archive_fallback"]) else "running",
            detail=auth_detail,
            progress=30,
        )

        # Stage 4: Measurement retrieval (never start SAR processing until raster exists)
        _update_stage(
            job,
            "measurement_retrieval",
            "running",
            detail=f"Retrieving {request.polarization} GRD measurement GeoTIFF...",
            progress=36,
        )

        def _on_progress(msg: str) -> None:
            _update_stage(job, "measurement_retrieval", "running", detail=msg)

        raster_path, retrieval_method = await retrieve_grd_measurement(
            observation, request.polarization, progress_callback=_on_progress
        )
        _update_stage(
            job,
            "measurement_retrieval",
            "completed",
            detail=f"{raster_path.name} ({retrieval_method})",
            progress=48,
        )

        # Stage 5: Raster validation BEFORE SAR preprocessing
        _update_stage(
            job,
            "raster_validation",
            "running",
            detail="Opening GeoTIFF with Rasterio, checking CRS/GCPs, dtype, nodata & polarization...",
            progress=55,
        )
        val_summary = await asyncio.to_thread(
            validate_sar_raster,
            raster_path,
            request.polarization,
            observation.polarizations,
        )
        _update_stage(
            job,
            "raster_validation",
            "completed",
            detail=(
                f"{val_summary.width}x{val_summary.height} {val_summary.dtype} · "
                f"{round(val_summary.valid_pixel_ratio * 100, 1)}% valid px · {val_summary.crs_summary}"
            ),
            progress=62,
        )

        # Stage 6: SAR preprocessing (only after raster passes validation)
        _update_stage(
            job,
            "sar_preprocessing",
            "running",
            detail="Calibrating amplitude DN to dB backscatter & masking land clutter...",
            progress=72,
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
            "sar_preprocessing",
            "completed",
            detail=f"{preprocessed.metadata.overview_width}x{preprocessed.metadata.overview_height}px dB overview + PNGs",
            progress=82,
        )

        # Stage 7: 2D CA-CFAR Detection
        _update_stage(
            job,
            "cfar_detection",
            "running",
            detail=f"Running 2D CA-CFAR (k={request.threshold_sigma}, guard={request.guard_radius}, train={request.training_radius})...",
            progress=90,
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
            progress=95,
        )

        # Stage 8: Georeferencing & Artifact persistence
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
            "georeferencing",
            "completed",
            detail=f"EPSG:4326 GeoJSON + {len(detections)} candidate(s) saved",
            progress=100,
        )

    except GrdRetrievalError as exc:
        job.status = "failed"
        job.failure_reason = exc.failure_reason
        job.error_message = exc.message
        if exc.auth_required:
            job.auth_required_reason = exc.message
        failed_stage = (
            "authentication"
            if exc.failure_reason in ("missing_credentials", "invalid_credentials", "expired_token", "access_denied")
            else "product_selection"
            if exc.failure_reason == "unsupported_polarization"
            else "measurement_retrieval"
        )
        _update_stage(job, failed_stage, "failed", detail=exc.message)
    except RasterValidationError as exc:
        job.status = "failed"
        job.failure_reason = exc.failure_reason
        job.error_message = exc.message
        _update_stage(job, "raster_validation", "failed", detail=exc.message)
    except Exception as exc:
        from fastapi import HTTPException

        job.status = "failed"
        if isinstance(exc, HTTPException) and exc.status_code == 404:
            job.failure_reason = "product_unavailable"
            job.error_message = str(exc.detail)
            _update_stage(job, "product_selection", "failed", detail=str(exc.detail))
        else:
            job.failure_reason = "pipeline_error"
            job.error_message = str(exc.detail if isinstance(exc, HTTPException) else exc)
            failed_key = "measurement_retrieval"
            for st in job.stages:
                if st.status == "running":
                    failed_key = st.key
                    break
            _update_stage(job, failed_key, "failed", detail=job.error_message)
