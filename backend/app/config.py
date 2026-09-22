from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    app_name: str = "RehabBridge API"
    environment: str = "development"
    mongo_url: str = "mongodb://localhost:27017"
    mongo_db: str = "rehabbridge"
    jwt_secret: str = "development-only-change-me"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 30
    refresh_token_days: int = 14
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    storage_backend: str = "local"
    upload_dir: Path = Path("uploads")
    max_upload_bytes: int = 10 * 1024 * 1024
    max_audio_duration_seconds: int = 300
    enable_real_speech_models: bool = False
    wav2vec_bilstm_weights: Path = Path("models/best_model.pth")
    gemini_api_key: str | None = None
    speech_mock_mode: bool = False
    use_memory_store: bool = False

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
