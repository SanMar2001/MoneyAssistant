from datetime import UTC, datetime, timedelta

import jwt

from backend.core.config import settings
from backend.core.security import decode_access_token


async def test_login_success_returns_usable_token(client, create_user_fixture):
    user = await create_user_fixture(
        email="user@example.com",
        password="ValidPass123",
    )

    response = await client.post(
        "/auth/login",
        json={"email": "user@example.com", "password": "ValidPass123"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"

    payload = decode_access_token(body["access_token"])
    assert set(payload) == {"sub", "ver", "exp"}
    assert payload["sub"] == str(user.id)
    assert payload["ver"] == 0

    me = await client.get(
        "/users/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )

    assert me.status_code == 200
    me_body = me.json()["body"]
    assert me_body["id"] == str(user.id)
    assert me_body["email"] == "user@example.com"
    assert "password_hash" not in me.text


async def test_login_invalid_credentials_returns_401(client, create_user_fixture):
    await create_user_fixture(password="ValidPass123")

    wrong_password = await client.post(
        "/auth/login",
        json={"email": "user@example.com", "password": "WrongPass123"},
    )
    unknown_email = await client.post(
        "/auth/login",
        json={"email": "missing@example.com", "password": "ValidPass123"},
    )

    assert wrong_password.status_code == 401
    assert unknown_email.status_code == 401


async def test_inactive_user_login_returns_401(
    client, create_user_fixture, db_session
):
    user = await create_user_fixture(password="ValidPass123")
    user.active = False
    await db_session.commit()

    response = await client.post(
        "/auth/login",
        json={"email": "user@example.com", "password": "ValidPass123"},
    )

    assert response.status_code == 401


async def test_token_for_deactivated_user_returns_401(
    client, create_user_fixture, auth_headers, db_session
):
    user = await create_user_fixture(password="ValidPass123")
    headers = await auth_headers("user@example.com", "ValidPass123")

    user.active = False
    await db_session.commit()

    response = await client.get("/users/me", headers=headers)

    assert response.status_code == 401


async def test_malformed_token_returns_401(client):
    response = await client.get(
        "/users/me",
        headers={"Authorization": "Bearer not-a-valid-token"},
    )

    assert response.status_code == 401


async def test_expired_token_returns_401(client, create_user_fixture):
    user = await create_user_fixture()

    expired = jwt.encode(
        {
            "sub": str(user.id),
            "exp": datetime.now(UTC) - timedelta(minutes=1),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )

    response = await client.get(
        "/users/me",
        headers={"Authorization": f"Bearer {expired}"},
    )

    assert response.status_code == 401


async def test_missing_authorization_header_returns_401(client):
    response = await client.get("/users/me")

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"


async def test_health_returns_200(client):
    response = await client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_cors_preflight_allows_configured_origin(client):
    origin = settings.cors_origins[0]

    response = await client.options(
        "/health",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == origin
