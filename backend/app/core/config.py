from functools import lru_cache
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    app_name: str = "CoastalShield AI API"
    app_version: str = "0.3.0-phase3-step1"
    environment: str = "development"
    api_prefix: str = "/api"
    host: str = "127.0.0.1"
    port: int = 8000

    cors_origins: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    database_url: str = ""
    data_mode: str = "SAMPLE_DATA"
    satellite_ingestion_enabled: bool = True
    ais_stream_enabled: bool = False
    ai_agents_enabled: bool = False

    # Copernicus Data Space Ecosystem (CDSE) STAC API configuration
    cdse_stac_base_url: str = "https://stac.dataspace.copernicus.eu/v1"
    cdse_stac_collection: str = "sentinel-1-grd"
    cdse_request_timeout_seconds: float = 20.0
    cdse_token_url: str = (
        "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
    )
    cdse_client_id: str = "cdse-public"
    cdse_client_secret: str = ""
    cdse_username: str = ""
    cdse_password: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> List[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        if isinstance(value, list):
            return [str(origin).strip() for origin in value if str(origin).strip()]
        return ["http://localhost:5173", "http://127.0.0.1:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
