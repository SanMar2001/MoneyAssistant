import jwt
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.core.config import Settings, settings
from backend.core.security import create_access_token, decode_access_token
from backend.main import app


def test_jwt_algorithm_setting_is_used(monkeypatch):
    monkeypatch.setattr(settings, "jwt_algorithm", "HS512")

    token = create_access_token({"sub": "abc"})

    assert jwt.get_unverified_header(token)["alg"] == "HS512"
    assert decode_access_token(token)["sub"] == "abc"

    monkeypatch.setattr(settings, "jwt_algorithm", "HS256")

    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(token)


def _settings(**overrides) -> Settings:
    values = {
        "database_url": "postgresql+asyncpg://user:pass@localhost/db",
        "jwt_secret_key": "k" * 32,
        "jwt_algorithm": "HS256",
        "jwt_access_token_expire_minutes": 30,
        **overrides,
    }
    return Settings(**values, _env_file=None)


def test_unsupported_jwt_algorithm_rejected():
    with pytest.raises(ValidationError, match="jwt_algorithm"):
        _settings(jwt_algorithm="none")


@pytest.mark.parametrize(
    ("algorithm", "minimum"), [("HS256", 32), ("HS384", 48), ("HS512", 64)]
)
def test_short_jwt_secret_rejected_without_leaking_it(algorithm, minimum):
    short = "s3cr3t-" + "x" * (minimum - 8)

    with pytest.raises(ValidationError, match=f"at least {minimum} bytes") as exc:
        _settings(jwt_secret_key=short, jwt_algorithm=algorithm)

    assert "s3cr3t" not in str(exc.value)
    assert "user:pass" not in str(exc.value)
    _settings(jwt_secret_key=short + "x", jwt_algorithm=algorithm)


def test_wildcard_cors_origin_rejected():
    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        _settings(cors_origins=["http://localhost:3000", "*"])


def test_db_echo_controlled_by_environment(monkeypatch):
    monkeypatch.setenv("DB_ECHO", "true")

    assert _settings().db_echo is True


def test_cors_allows_configured_origin():
    origin = settings.cors_origins[0]

    response = TestClient(app).get("/health", headers={"Origin": origin})

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == origin


def test_cors_rejects_unknown_origin():
    response = TestClient(app).get(
        "/health",
        headers={"Origin": "http://evil.example"},
    )

    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers
