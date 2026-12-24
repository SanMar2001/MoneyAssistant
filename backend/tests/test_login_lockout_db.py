"""Three wrong passwords lock the account for five minutes (ADR-0013)."""

import asyncio
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from backend.models.user import User
from backend.services.user_service import authenticate_user, reset_password

GOOD = "ValidPass123"


async def _login(client, password: str) -> int:
    response = await client.post(
        "/auth/login",
        json={"email": "user@example.com", "password": password},
    )
    return response.status_code


async def test_third_failure_locks_until_the_time_passes(
    client, create_user_fixture, engine
):
    await create_user_fixture()
    for _ in range(3):
        assert await _login(client, "wrong-password") == 401

    assert await _login(client, GOOD) == 401

    async with engine.begin() as conn:
        until = await conn.scalar(select(User.locked_until))
        assert timedelta(minutes=4) < until - datetime.now(UTC)
        assert until - datetime.now(UTC) <= timedelta(minutes=5)
        await conn.execute(update(User).values(locked_until=datetime.now(UTC)))

    # A new round starts after the lockout: one mistake does not lock again.
    assert await _login(client, "wrong-password") == 401
    assert await _login(client, GOOD) == 200


async def test_success_restarts_the_count(client, create_user_fixture):
    await create_user_fixture()
    for _ in range(2):
        for _ in range(2):
            assert await _login(client, "wrong-password") == 401
        assert await _login(client, GOOD) == 200


async def test_simultaneous_failures_are_all_counted(
    create_user_fixture, engine
):
    await create_user_fixture()
    sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def fail() -> None:
        async with sessions() as db:
            await authenticate_user(db, "user@example.com", "wrong-password")

    await asyncio.gather(fail(), fail(), fail())

    async with engine.connect() as conn:
        assert await conn.scalar(select(User.locked_until)) is not None


async def test_cli_reset_unlocks(client, create_user_fixture, engine):
    await create_user_fixture()
    for _ in range(3):
        await _login(client, "wrong-password")

    async with async_sessionmaker(engine)() as db:
        await reset_password(db, "user@example.com", "Another-Pass-456")

    assert await _login(client, "Another-Pass-456") == 200
