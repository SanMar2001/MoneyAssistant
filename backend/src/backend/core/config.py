from typing import Literal, Self

from pydantic import Field, field_validator, model_validator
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
        # Validation errors would otherwise print secrets at startup.
        hide_input_in_errors=True,
    )

    @field_validator("cors_origins")
    @classmethod
    def _reject_wildcard_origin(cls, origins: list[str]) -> list[str]:
        # The API allows credentials, so "*" would trust every site.
        if "*" in origins:
            raise ValueError("CORS_ORIGINS must list explicit origins, not '*'")
        return origins

    @model_validator(mode="after")
    def _require_strong_jwt_secret(self) -> Self:
        # RFC 7518 3.2: an HMAC key must be at least as long as the hash output.
        minimum = int(self.jwt_algorithm.removeprefix("HS")) // 8
        if len(self.jwt_secret_key.encode()) < minimum:
            raise ValueError(
                f"JWT_SECRET_KEY must be at least {minimum} bytes "
                f"for {self.jwt_algorithm}"
            )
        return self


settings = Settings()
