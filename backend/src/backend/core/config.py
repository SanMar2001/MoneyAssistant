from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str
    jwt_secret_key: str
    jwt_algorithm: Literal["HS256", "HS384", "HS512"]
    jwt_access_token_expire_minutes: int
    db_echo: bool = False
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    ai_base_url: str | None = None
    ai_model: str | None = None
    ai_timeout_seconds: float = Field(default=60.0, gt=0, le=300)
    # Whole chat turn. Capped so the frontend chat timeout (130 s) stays above it.
    ai_turn_timeout_seconds: float = Field(default=120.0, gt=0, le=120)
    ai_max_tool_rounds: int = Field(default=4, ge=1, le=10)
    ai_pending_action_ttl_seconds: int = Field(default=600, ge=1, le=3600)

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
    )


settings = Settings()
