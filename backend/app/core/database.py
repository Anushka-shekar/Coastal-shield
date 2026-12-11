from pathlib import Path
import threading
from typing import Generator, Optional

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import OperationalError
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


_init_lock = threading.Lock()
_db_initialized = False


def init_db() -> None:
    """Create ORM tables idempotently and safely across concurrent workers."""
    global _db_initialized
    if engine is None or _db_initialized:
        return
    with _init_lock:
        if _db_initialized:
            return
        # Import models so metadata registers all mapped tables before create_all
        import app.models.anomaly  # noqa: F401
        import app.models.ai_investigation  # noqa: F401
        import app.models.alert  # noqa: F401
        import app.models.investigation_report  # noqa: F401
        import app.core.security  # noqa: F401

        try:
            Base.metadata.create_all(bind=engine, checkfirst=True)
        except OperationalError as exc:
            if "already exists" not in str(exc).lower():
                raise
        _db_initialized = True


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
    """Return non-sensitive database readiness & live connectivity metadata."""
    postgres_configured = bool(settings.database_url.strip())
    reachable = False
    error_note = ""
    if engine is not None:
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            reachable = True
        except Exception as exc:
            reachable = False
            error_note = f"Database unreachable ({exc.__class__.__name__})"

    return {
        "configured": postgres_configured or (engine is not None),
        "reachable": reachable,
        "engine_planned": "PostgreSQL + PostGIS",
        "active_backend": "PostgreSQL/Configured" if postgres_configured else "SQLite Operational Store",
        "status": (
            ("configured_active" if postgres_configured else "sqlite_operational_active")
            if reachable
            else "database_unavailable"
        ),
        "error": error_note,
    }
