from typing import Any, Literal, Optional

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Response
from fastapi.responses import FileResponse

from app.schemas.sar_processing import (
    SarDetectionsResponse,
    SarJobListResponse,
    SarProcessingJob,
    SarProcessingRequest,
)
from app.schemas.satellite import (
    SatelliteHealthResponse,
    SatelliteObservation,
    SatelliteSearchResponse,
)
from app.services.sar_pipeline_service import (
    create_processing_job,
    run_sar_processing_job,
)
from app.services.sar_storage import (
    get_job_dir,
    list_all_jobs,
    load_detections,
    load_geojson,
    load_job,
)
from app.services.satellite_service import (
    check_satellite_health,
    fetch_observation_preview,
    get_sentinel1_observation,
    search_sentinel1_observations,
)

router = APIRouter(prefix="/satellite", tags=["Satellite Intelligence (CDSE STAC)"])


@router.get("/health", response_model=SatelliteHealthResponse)
async def satellite_health() -> SatelliteHealthResponse:
    return await check_satellite_health()


@router.get("/search", response_model=SatelliteSearchResponse)
@router.get("/scenes", response_model=SatelliteSearchResponse)
async def satellite_search(
    west: float = Query(..., description="Western longitude (-180 to 180)"),
    south: float = Query(..., description="Southern latitude (-90 to 90)"),
    east: float = Query(..., description="Eastern longitude (-180 to 180)"),
    north: float = Query(..., description="Northern latitude (-90 to 90)"),
    start_date: Optional[str] = Query(
        default=None, description="Start date (YYYY-MM-DD)"
    ),
    end_date: Optional[str] = Query(
        default=None, description="End date (YYYY-MM-DD)"
    ),
    limit: int = Query(default=12, ge=1, le=50),
) -> SatelliteSearchResponse:
    return await search_sentinel1_observations(
        west=west,
        south=south,
        east=east,
        north=north,
        start_date=start_date,
        end_date=end_date,
        limit=limit,
    )


@router.get("/observations/{observation_id}", response_model=SatelliteObservation)
async def satellite_observation_detail(
    observation_id: str,
) -> SatelliteObservation:
    return await get_sentinel1_observation(observation_id)


@router.get("/observations/{observation_id}/preview")
async def satellite_observation_preview(observation_id: str) -> Response:
    content, media_type = await fetch_observation_preview(observation_id)
    return Response(
        content=content,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=3600"},
    )


@router.post("/process", response_model=SarProcessingJob, status_code=202)
async def start_sar_processing(
    request: SarProcessingRequest,
    background_tasks: BackgroundTasks,
) -> SarProcessingJob:
    """
    Initiate asynchronous Sentinel-1 GRD retrieval, SAR preprocessing,
    2D CA-CFAR candidate detection, and WGS84 georeferencing.
    """
    if request.training_radius <= request.guard_radius + 1:
        raise HTTPException(
            status_code=422,
            detail="training_radius must be at least guard_radius + 2 pixels.",
        )

    job = create_processing_job(request)
    background_tasks.add_task(run_sar_processing_job, job.job_id, request)
    return job


@router.get("/jobs", response_model=SarJobListResponse)
async def list_sar_jobs() -> SarJobListResponse:
    jobs = list_all_jobs()
    return SarJobListResponse(jobs=jobs, total=len(jobs))


@router.get("/jobs/{job_id}", response_model=SarProcessingJob)
async def get_sar_job_status(job_id: str) -> SarProcessingJob:
    job = load_job(job_id)
    if job is None:
        raise HTTPException(
            status_code=404, detail=f"SAR processing job '{job_id}' not found."
        )
    return job


@router.get("/jobs/{job_id}/detections", response_model=SarDetectionsResponse)
async def get_sar_job_detections(job_id: str) -> SarDetectionsResponse:
    job = load_job(job_id)
    if job is None:
        raise HTTPException(
            status_code=404, detail=f"SAR processing job '{job_id}' not found."
        )
    detections = load_detections(job_id)
    return SarDetectionsResponse(
        job_id=job.job_id,
        scene_id=job.scene_id,
        status=job.status,
        detections_count=len(detections),
        detections=detections,
    )


@router.get("/jobs/{job_id}/geojson")
async def get_sar_job_geojson(job_id: str) -> dict[str, Any]:
    geojson = load_geojson(job_id)
    if geojson is None:
        raise HTTPException(
            status_code=404,
            detail=f"GeoJSON detections not available for job '{job_id}'.",
        )
    return geojson


@router.get("/jobs/{job_id}/images/{kind}")
async def get_sar_job_image(
    job_id: str,
    kind: Literal["original", "processed"],
) -> FileResponse:
    job_dir = get_job_dir(job_id)
    img_path = job_dir / f"{kind}.png"
    if not img_path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"'{kind}' SAR visualization image not found for job '{job_id}'.",
        )
    return FileResponse(path=img_path, media_type="image/png")
