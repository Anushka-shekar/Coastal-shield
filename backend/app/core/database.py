from typing import Optional

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    """Base SQLAlchemy declarative class for future PostgreSQL + PostGIS models."""


def build_engine(database_url: str) -> Optional[Engine]:
    """Create a SQLAlchemy engine only when a database URL is configured."""
    if not database_url:
        return None
    return create_engine(database_url, pool_pre_ping=True, future=True)


settings = get_settings()
engine: Optional[Engine] = build_engine(settings.database_url)
SessionLocal = (
    sessionmaker(autocommit=False, autoflush=False, bind=engine)
    if engine is not None
    else None
)


def get_database_status() -> dict[str, str | bool]:
    """Return non-sensitive database readiness metadata for health & settings views."""
    configured = bool(settings.database_url)
    return {
        "configured": configured,
        "engine_planned": "PostgreSQL + PostGIS",
        "status": "configured_not_initialized" if configured else "sample_mode_in_memory",
    }
