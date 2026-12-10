from pathlib import Path
from typing import Generator, Optional

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    """Base SQLAlchemy declarative class for CoastalShield AI persistence."""


def _resolve_effective_database_url() -> tuple[str, bool]:
    """
    Use DATABASE_URL (PostgreSQL + PostGIS) if configured, otherwise store structured
    Phase 6 operational records in a local SQLite database inside satellite_data_dir.
    Returns (url, is_sqlite).
    """
    settings = get_settings()
    if settings.database_url.strip():
        url = settings.database_url.strip()
        return url, url.startswith("sqlite")

    data_root = Path(settings.satellite_data_dir)
    data_root.mkdir(parents=True, exist_ok=True)
    db_path = (data_root / "coastalshield.db").resolve()
    return f"sqlite:///{db_path.as_posix()}", True


def build_engine(database_url: str, is_sqlite: bool = False) -> Optional[Engine]:
    """Create a SQLAlchemy engine with appropriate dialect connection args."""
    if not database_url:
        return None
    connect_args = {"check_same_thread": False} if is_sqlite else {}
    return create_engine(
        database_url,
        pool_pre_ping=True,
        connect_args=connect_args,
        future=True,
    )


settings = get_settings()
_effective_url, _is_sqlite = _resolve_effective_database_url()
engine: Optional[Engine] = build_engine(_effective_url, is_sqlite=_is_sqlite)
SessionLocal = (
    sessionmaker(autocommit=False, autoflush=False, bind=engine)
    if engine is not None
    else None
)


def init_db() -> None:
    """Create ORM tables if they do not exist."""
    if engine is None:
        return
    # Import models so metadata registers all mapped tables before create_all
    import app.models.anomaly  # noqa: F401
    import app.models.ai_investigation  # noqa: F401

    Base.metadata.create_all(bind=engine)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    if SessionLocal is None:
        raise RuntimeError("Database session factory is not initialized.")
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_database_status() -> dict[str, str | bool]:
    """Return non-sensitive database readiness metadata for health & settings views."""
    postgres_configured = bool(settings.database_url.strip())
    return {
        "configured": postgres_configured or (engine is not None),
        "engine_planned": "PostgreSQL + PostGIS",
        "active_backend": "PostgreSQL/Configured" if postgres_configured else "SQLite Operational Store",
        "status": "configured_active" if postgres_configured else "sqlite_operational_active",
    }
