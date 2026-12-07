from datetime import datetime, timezone

from fastapi import APIRouter

from app.core.config import get_settings
from app.core.database import get_database_status

router = APIRouter(tags=["Health & Configuration"])


@router.get("/health")
def health_check() -> dict[str, object]:
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment,
        "data_mode": settings.data_mode,
        "database": get_database_status(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/settings/overview")
def settings_overview() -> dict[str, object]:
    settings = get_settings()
    return {
        "application": {
            "name": settings.app_name,
            "version": settings.app_version,
            "environment": settings.environment,
            "data_mode": settings.data_mode,
            "phase": "Phase 1 - Project Foundation",
        },
        "integrations": {
            "satellite_ingestion_enabled": settings.satellite_ingestion_enabled,
            "ais_stream_enabled": settings.ais_stream_enabled,
            "ai_agents_enabled": settings.ai_agents_enabled,
        },
        "database": get_database_status(),
        "security": {
            "cors_origins_count": len(settings.cors_origins),
            "secrets_loaded_from_env": True,
            "api_keys_required_phase1": False,
        },
    }
