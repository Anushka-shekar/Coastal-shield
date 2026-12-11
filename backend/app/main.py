from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import (
    ai_investigations,
    ais,
    alerts,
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
from app.core.logging_config import configure_logging

logger = configure_logging()


def create_app() -> FastAPI:
    settings = get_settings()

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "CoastalShield AI backend integrating Copernicus Sentinel-1 SAR processing, "
            "AIS correlation, deterministic anomaly detection, LangGraph multi-agent "
            "investigations, alerting, PDF reporting, and audit security."
        ),
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Accept", "Authorization", "X-API-Key"],
    )

    @application.middleware("http")
    async def security_headers_middleware(request: Request, call_next):  # type: ignore[no-untyped-def]
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
        return response

    @application.exception_handler(Exception)
    async def sanitized_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error. Consult server logs for diagnostics."},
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
    application.include_router(alerts.router, prefix=prefix)
    application.include_router(reports.router, prefix=prefix)

    init_db()
    logger.info("CoastalShield AI backend initialized (env=%s).", settings.environment)

    @application.get("/")
    def root() -> dict[str, str]:
        return {
            "service": settings.app_name,
            "phase": "Phase 8 - Investigation Reports, Alerts, Security & Deployment",
            "docs": "/docs",
            "health": f"{prefix}/health",
        }

    return application


app = create_app()
