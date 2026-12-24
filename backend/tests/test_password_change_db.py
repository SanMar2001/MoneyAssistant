"""ADR-0013: password change, session closing, last admin and CLI recovery."""

import asyncio
import os
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import jwt
import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from backend.core.config import settings
from backend.core.security import hash_password
from backend.exceptions.user import (
    InvalidCurrentPasswordError,
    LastActiveAdminError,
)
from backend.models.user import User
from backend.services.user_service import change_password, delete_user

OLD = "ValidPass123"
NEW = "Another-Pass-456"
BACKEND_DIR = Path(__file__).resolve().parent.parent


def _body(current: str = OLD, new: str = NEW) -> dict[str, str]:
    return {"current_password": current, "new_password": new}


async def test_change_closes_other_sessions_and_keeps_this_one(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture()
    this_session = await auth_headers()
    other_session = await auth_headers()

    response = await client.post(
        "/users/me/password", headers=this_session, json=_body()
    )

    assert response.status_code == 200
    assert set(response.json()) == {"access_token", "token_type"}
    renewed = {"Authorization": f"Bearer {response.json()['access_token']}"}
    assert (await client.get("/users/me", headers=renewed)).status_code == 200
    for closed in (this_session, other_session):
        assert (await client.get("/users/me", headers=closed)).status_code == 401

    credentials = {"email": "user@example.com", "password": OLD}
    assert (await client.post("/auth/login", json=credentials)).status_code == 401
    assert (
        await client.get("/users/me", headers=await auth_headers(password=NEW))
    ).status_code == 200


async def test_change_only_affects_the_person_of_the_token(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture()
    await create_user_fixture(email="other@example.com")
    other = await auth_headers("other@example.com")

    response = await client.post(
        "/users/me/password", headers=await auth_headers(), json=_body()
    )

    assert response.status_code == 200
    assert (await client.get("/users/me", headers=other)).status_code == 200
    await auth_headers("other@example.com", OLD)


async def test_wrong_current_password_returns_400_and_keeps_the_session(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture()
    headers = await auth_headers()

    response = await client.post(
        "/users/me/password", headers=headers, json=_body(current="WrongPass123")
    )

    assert response.status_code == 400
    assert (await client.get("/users/me", headers=headers)).status_code == 200
    await auth_headers(password=OLD)


@pytest.mark.parametrize("new", ["short", " " * 8, "x" * 129])
async def test_change_rejects_weak_passwords(
    client, create_user_fixture, auth_headers, new
):
    await create_user_fixture()
    headers = await auth_headers()

    response = await client.post(
        "/users/me/password", headers=headers, json=_body(new=new)
    )

    assert response.status_code == 422
    assert (await client.get("/users/me", headers=headers)).status_code == 200


async def test_change_requires_a_session(client):
    response = await client.post("/users/me/password", json=_body())

    assert response.status_code == 401


async def test_token_without_version_is_valid_until_the_first_change(
    client, create_user_fixture
):
    user = await create_user_fixture()
    legacy_token = jwt.encode(
        {"sub": str(user.id), "exp": datetime.now(UTC) + timedelta(minutes=5)},
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    legacy = {"Authorization": f"Bearer {legacy_token}"}

    assert (await client.get("/users/me", headers=legacy)).status_code == 200
    changed = await client.post(
        "/users/me/password", headers=legacy, json=_body()
    )
    assert changed.status_code == 200
    assert (await client.get("/users/me", headers=legacy)).status_code == 401


async def test_login_accepts_passwords_older_than_the_rules(
    client, create_user_fixture, auth_headers, db_session
):
    user = await create_user_fixture()
    for old_password in ("short", "x" * 200):
        user.password_hash = hash_password(old_password)
        await db_session.commit()
        await auth_headers(password=old_password)


async def test_overlapping_changes_apply_only_once(
    engine, create_user_fixture, db_session
):
    user = await create_user_fixture()
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async with session_factory() as first, session_factory() as second:
        # Both requests authenticated before either one changed the password.
        first_user = await first.get(User, user.id)
        second_user = await second.get(User, user.id)
        await change_password(first, first_user, OLD, NEW)
        with pytest.raises(InvalidCurrentPasswordError):
            await change_password(second, second_user, OLD, "Third-Pass-789")

    await db_session.refresh(user)
    assert user.token_version == 1


async def test_last_active_admin_cannot_be_deactivated(
    client, create_admin_fixture, auth_headers, db_session
):
    admin = await create_admin_fixture(email="admin@example.com")
    inactive = await create_admin_fixture(email="inactive@example.com")
    inactive.active = False
    await db_session.commit()
    headers = await auth_headers(admin.email)

    response = await client.delete(f"/users/{admin.id}", headers=headers)

    assert response.status_code == 409
    assert (await client.get("/users/me", headers=headers)).status_code == 200
    # An unknown user is still 404 and an inactive admin is not the last one.
    unknown = await client.delete(f"/users/{uuid4()}", headers=headers)
    assert unknown.status_code == 404
    again = await client.delete(f"/users/{inactive.id}", headers=headers)
    assert again.status_code == 200


async def test_admin_can_be_deactivated_while_another_is_active(
    client, create_admin_fixture, auth_headers
):
    admin = await create_admin_fixture(email="admin@example.com")
    await create_admin_fixture(email="second@example.com")

    response = await client.delete(
        f"/users/{admin.id}", headers=await auth_headers(admin.email)
    )

    assert response.status_code == 200


async def test_simultaneous_deactivations_keep_one_admin(
    engine, db_session, create_admin_fixture
):
    admins = [
        await create_admin_fixture(email=f"admin{number}@example.com")
        for number in (1, 2)
    ]
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async with session_factory() as first, session_factory() as second:
        # The first request holds its locks until it commits.
        commit = first.commit
        locked, release = asyncio.Event(), asyncio.Event()

        async def paused_commit():
            await first.flush()
            locked.set()
            await release.wait()
            await commit()

        first.commit = paused_commit
        deactivate_first = asyncio.create_task(delete_user(first, admins[0].id))
        await locked.wait()
        deactivate_second = asyncio.create_task(delete_user(second, admins[1].id))
        await asyncio.sleep(0.3)
        assert not deactivate_second.done()

        release.set()
        assert (await deactivate_first).active is False
        with pytest.raises(LastActiveAdminError):
            await deactivate_second

    active = await db_session.scalar(
        select(func.count()).select_from(User).where(User.active)
    )
    assert active == 1


def _run_reset(database_url: str, email: str, *answers: str):
    """Run the real command, answering its prompts (getpass needs a console)."""
    code = (
        "import getpass, runpy, sys\n"
        f"answers = iter({answers!r})\n"
        "getpass.getpass = lambda prompt: next(answers)\n"
        f"sys.argv = ['reset_password', '--email', {email!r}]\n"
        "runpy.run_module('backend.cli.reset_password', run_name='__main__')\n"
    )
    return subprocess.run(
        [sys.executable, "-c", code],
        cwd=BACKEND_DIR,
        env={**os.environ, "DATABASE_URL": database_url},
        capture_output=True,
        text=True,
        check=False,
    )


async def test_cli_reactivates_resets_and_closes_sessions(
    client, create_admin_fixture, auth_headers, db_session, test_database_url
):
    admin = await create_admin_fixture(email="admin@example.com")
    headers = await auth_headers(admin.email)
    admin.active = False
    await db_session.commit()

    result = _run_reset(test_database_url, "admin@EXAMPLE.com", NEW, NEW)

    assert result.returncode == 0, result.stderr
    assert NEW not in result.stdout + result.stderr
    await db_session.refresh(admin)
    assert admin.active is True
    assert (await client.get("/users/me", headers=headers)).status_code == 401
    await auth_headers(admin.email, NEW)


@pytest.mark.parametrize(
    ("email", "answers", "message"),
    [
        ("user@example.com", (NEW, "different"), "do not match"),
        ("user@example.com", ("short", "short"), "8 to 128"),
        ("missing@example.com", (NEW, NEW), "No account"),
        ("not-an-email", (NEW, NEW), "Invalid data"),
    ],
)
async def test_cli_refuses_invalid_input(
    create_user_fixture, auth_headers, test_database_url, email, answers, message
):
    await create_user_fixture()

    result = _run_reset(test_database_url, email, *answers)

    assert result.returncode != 0
    assert message in result.stderr
    await auth_headers(password=OLD)


def test_cli_does_not_accept_the_password_as_an_argument():
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "backend.cli.reset_password",
            "--email",
            "user@example.com",
            "--password",
            NEW,
        ],
        cwd=BACKEND_DIR,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 2
    assert "unrecognized arguments" in result.stderr
