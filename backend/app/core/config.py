from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    app_name: str = "CoastalShield AI API"
    app_version: str = "0.4.0-phase4"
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

    # Copernicus Data Space Ecosystem (CDSE) STAC & OData API configuration
    cdse_stac_base_url: str = "https://stac.dataspace.copernicus.eu/v1"
    cdse_stac_collection: str = "sentinel-1-grd"
    cdse_odata_download_url: str = "https://download.dataspace.copernicus.eu/odata/v1"
    cdse_request_timeout_seconds: float = 25.0
    cdse_token_url: str = (
        "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
    )
    cdse_client_id: str = "cdse-public"
    cdse_client_secret: str = ""
    cdse_username: str = ""
    cdse_password: str = ""
    cdse_s3_endpoint: str = "https://eodata.dataspace.copernicus.eu"
    cdse_s3_access_key: str = ""
    cdse_s3_secret_key: str = ""

    # Phase 4 SAR processing configuration
    satellite_data_dir: str = str(
        Path(__file__).resolve().parents[2] / "data" / "satellite"
    )
    sar_default_polarization: str = "VV"
    sar_max_overview_dim: int = 1600
    allow_open_archive_fallback: bool = True
    planetary_computer_stac_url: str = "https://planetarycomputer.microsoft.com/api/stac/v1"
    planetary_computer_sas_url: str = (
        "https://planetarycomputer.microsoft.com/api/sas/v1/token/sentinel-1-grd"
    )

    # Phase 5 AIS integration & SAR-AIS correlation configuration
    ais_default_provider: str = "digitraffic"
    digitraffic_ais_base_url: str = "https://meri.digitraffic.fi/api/ais/v1"
    digitraffic_user_agent: str = "CoastalShieldAI/0.5 (maritime-research)"
    barentswatch_token_url: str = "https://id.barentswatch.no/connect/token"
    barentswatch_ais_url: str = "https://live.ais.barentswatch.no/v1/latest/combined"
    barentswatch_client_id: str = ""
    barentswatch_client_secret: str = ""
    global_ais_api_url: str = ""
    global_ais_api_key: str = ""
    aisstream_api_key: str = ""
    aisstream_ws_url: str = "wss://stream.aisstream.io/v0/stream"
    aisstream_sample_seconds: float = 8.0
    ais_default_max_distance_km: float = 5.0
    ais_default_max_time_diff_minutes: float = 90.0

    # Phase 7 Multi-Agent AI Investigation & Optional LLM Provider Configuration
    llm_provider: str = "auto"  # auto | openai | gemini | ollama | none
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    gemini_api_key: str = ""
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"
    gemini_model: str = "gemini-2.5-flash"
    ollama_base_url: str = ""
    ollama_model: str = "llama3.1"
    llm_timeout_seconds: float = 25.0

    # Phase 8 Notifications (Optional SMTP Email Service), Security & Production Logging
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_use_tls: bool = True
    smtp_from_email: str = ""
    api_auth_enabled: bool = False
    api_access_token: str = ""
    log_level: str = "INFO"
    log_file: str = ""

    model_config = SettingsConfigDict(
        env_file=(str(Path(__file__).resolve().parents[2] / ".env"), ".env"),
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
