from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import (
    ai_investigations,
    ais,
    anomalies,
    coverage,
    dashboard,
    environment,
    health,
    investigations,
    reports,
    satellite,
    vessels,
)
from app.core.config import get_settings
from app.core.database import init_db


def create_app() -> FastAPI:
    settings = get_settings()

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "CoastalShield AI Phase 1 backend serving structured sample maritime, "
            "environmental, and investigation data."
        ),
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    prefix = settings.api_prefix
    application.include_router(health.router, prefix=prefix)
    application.include_router(dashboard.router, prefix=prefix)
    application.include_router(vessels.router, prefix=prefix)
    application.include_router(investigations.router, prefix=prefix)
    application.include_router(environment.router, prefix=prefix)
    application.include_router(coverage.router, prefix=prefix)
    application.include_router(satellite.router, prefix=prefix)
    application.include_router(ais.router, prefix=prefix)
    application.include_router(anomalies.router, prefix=prefix)
    application.include_router(ai_investigations.router, prefix=prefix)
    application.include_router(reports.router, prefix=prefix)

    init_db()

    @application.get("/")
    def root() -> dict[str, str]:
        return {
            "service": settings.app_name,
            "phase": "Phase 3, Step 1 - Real CDSE Sentinel-1 Integration",
            "docs": "/docs",
            "health": f"{prefix}/health",
        }

    return application


app = create_app()
