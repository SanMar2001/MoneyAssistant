from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient

from backend.core.database import get_db
from backend.core.security import decode_access_token, hash_password
from backend.main import app


class _Result:
    def __init__(self, user):
        self._user = user

    def scalar_one_or_none(self):
        return self._user


class _Session:
    def __init__(self, user):
        self._user = user

    async def execute(self, *args, **kwargs):
        return _Result(self._user)

    async def commit(self):
        pass


def _override_db(user):
    async def _get_db():
        yield _Session(user)

    return _get_db


def _login(payload):
    return TestClient(app).post("/auth/login", json=payload)


def test_login_invalid_credentials_returns_401():
    app.dependency_overrides[get_db] = _override_db(None)

    response = _login(
        {"email": "user@example.com", "password": "wrong-password"}
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_login_returns_typed_token_payload():
    user = SimpleNamespace(
        id=uuid4(),
        email="user@example.com",
        password_hash=hash_password("ValidPass123"),
        active=True,
        role="user",
        full_name=None,
        token_version=0,
        failed_login_attempts=0,
        locked_until=None,
    )
    app.dependency_overrides[get_db] = _override_db(user)

    response = _login(
        {"email": "user@example.com", "password": "ValidPass123"}
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"access_token", "token_type"}
    assert body["token_type"] == "bearer"

    payload = decode_access_token(body["access_token"])
    assert payload["sub"] == str(user.id)
    assert "role" not in payload
    assert "email" not in payload
