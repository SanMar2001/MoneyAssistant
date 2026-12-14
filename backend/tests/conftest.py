"""Shared pytest fixtures backed by an isolated PostgreSQL test database.

The test database URL is derived and exported to ``os.environ`` *before* any
``backend.*`` module is imported: ``backend.core.config.settings`` and the
SQLAlchemy engine are module-level singletons created at import time.

Tests never touch the development database. They use ``TEST_DATABASE_URL`` if
set, otherwise the configured ``DATABASE_URL`` with ``_test`` appended to the
database name (e.g. ``personal_manager`` -> ``personal_manager_test``).
"""

import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from uuid import uuid4

import httpx
import psycopg
import pytest
from httpx import ASGITransport
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_DIR / ".env"


class _RawSettings(BaseSettings):
    database_url: str

    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")


def _with_database(url: str, database: str) -> str:
    """Swap the database name while preserving the raw URL text.

    ``make_url`` + ``render_as_string`` re-percent-encodes passwords and
    reintroduces KI-BE-006 (Alembic configparser interpolation). Editing the
    raw string keeps the original characters intact.
    """
    parts = urlsplit(url)
    prefix, _, _ = parts.path.rpartition("/")
    return urlunsplit(
        (parts.scheme, parts.netloc, f"{prefix}/{database}", parts.query, "")
    )


def _database_name(url: str) -> str:
    return urlsplit(url).path.lstrip("/")


def _derive_test_database_url() -> str:
    explicit = os.environ.get("TEST_DATABASE_URL")
    if explicit:
        return explicit

    base = os.environ.get("DATABASE_URL") or _RawSettings().database_url
    return _with_database(base, f"{_database_name(base)}_test")


TEST_DATABASE_URL = _derive_test_database_url()

if "test" not in _database_name(TEST_DATABASE_URL).lower():
    raise pytest.UsageError(
        "Refusing to run against a non-test database "
        f"({_database_name(TEST_DATABASE_URL)!r}); the database name must "
        "contain 'test' to avoid truncating development data."
    )

os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ.setdefault(
    "JWT_SECRET_KEY",
    "test-only-secret-not-for-production-use-64-bytes-or-more-for-sha512",
)
os.environ.setdefault("JWT_ALGORITHM", "HS256")
os.environ.setdefault("JWT_ACCESS_TOKEN_EXPIRE_MINUTES", "30")
os.environ.setdefault("DB_ECHO", "false")
os.environ.setdefault(
    "CORS_ORIGINS",
    '["http://localhost:3000","http://127.0.0.1:3000"]',
)


def _admin_connect(database_url: str):
    parsed = make_url(database_url)
    return psycopg.connect(
        host=parsed.host,
        port=parsed.port,
        user=parsed.username,
        password=parsed.password,
        dbname="postgres",
        autocommit=True,
        connect_timeout=5,
    )


def _ensure_database(database_url: str) -> None:
    parsed = make_url(database_url)
    try:
        with _admin_connect(database_url) as conn:
            exists = conn.execute(
                "SELECT 1 FROM pg_database WHERE datname = %s",
                (parsed.database,),
            ).fetchone()
            if not exists:
                conn.execute(f'CREATE DATABASE "{parsed.database}"')
    except psycopg.OperationalError as exc:
        pytest.exit(
            "Test database is unreachable at "
            f"{parsed.host}:{parsed.port} (database {parsed.database!r}). "
            "Start Postgres (`docker compose up -d postgres`) or set "
            f"TEST_DATABASE_URL. Error: {exc}",
            returncode=1,
        )


def _run_alembic(
    args: list[str], database_url: str
) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env["DATABASE_URL"] = database_url
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


@pytest.fixture(scope="session")
def _prepared_test_database() -> str:
    _ensure_database(TEST_DATABASE_URL)

    result = _run_alembic(["upgrade", "head"], TEST_DATABASE_URL)
    if result.returncode != 0:
        pytest.fail(
            "alembic upgrade head failed for the test database:\n"
            f"{result.stdout}\n{result.stderr}"
        )

    return TEST_DATABASE_URL


@pytest.fixture(scope="session")
def test_database_url(_prepared_test_database: str) -> str:
    return TEST_DATABASE_URL


@pytest.fixture
def run_alembic():
    def factory(args: list[str], database_url: str):
        return _run_alembic(args, database_url)

    return factory


@pytest.fixture
async def engine(_prepared_test_database: str):
    test_engine = create_async_engine(TEST_DATABASE_URL, poolclass=NullPool)
    try:
        yield test_engine
    finally:
        await test_engine.dispose()


@pytest.fixture
async def db_session(engine):
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "TRUNCATE movements, categories, accounts, users RESTART IDENTITY CASCADE"
            )
        )

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield session


@pytest.fixture
async def client(db_session):
    from backend.core.database import get_db
    from backend.main import app

    async def _override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    transport = ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://test"
    ) as http_client:
        yield http_client


@pytest.fixture
def create_user_fixture(db_session):
    from backend.core.roles import UserRole
    from backend.schemas.user import UserCreate
    from backend.services.user_service import create_user

    async def factory(
        email: str = "user@example.com",
        password: str = "ValidPass123",
        full_name: str | None = None,
        role: UserRole = UserRole.USER,
    ):
        user_data = UserCreate(
            email=email,
            password=password,
            full_name=full_name,
        )
        return await create_user(db_session, user_data, role=role)

    return factory


@pytest.fixture
def create_admin_fixture(create_user_fixture):
    from backend.core.roles import UserRole

    async def factory(
        email: str = "admin@example.com",
        password: str = "ValidPass123",
        full_name: str | None = None,
    ):
        return await create_user_fixture(
            email=email,
            password=password,
            full_name=full_name,
            role=UserRole.ADMIN,
        )

    return factory


@pytest.fixture
def auth_headers(client):
    async def factory(
        email: str = "user@example.com",
        password: str = "ValidPass123",
    ) -> dict[str, str]:
        response = await client.post(
            "/auth/login",
            json={"email": email, "password": password},
        )
        assert response.status_code == 200, response.text
        token = response.json()["access_token"]
        return {"Authorization": f"Bearer {token}"}

    return factory


@pytest.fixture
def create_temp_database(test_database_url: str):
    created: list[str] = []

    def factory() -> str:
        name = f"moneyassistant_migtest_{uuid4().hex}"
        with _admin_connect(test_database_url) as conn:
            conn.execute(f'CREATE DATABASE "{name}"')
        created.append(name)
        return _with_database(test_database_url, name)

    yield factory

    for name in created:
        with _admin_connect(test_database_url) as conn:
            conn.execute(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                "WHERE datname = %s AND pid <> pg_backend_pid()",
                (name,),
            )
            conn.execute(f'DROP DATABASE IF EXISTS "{name}"')
            remaining = conn.execute(
                "SELECT 1 FROM pg_database WHERE datname = %s",
                (name,),
            ).fetchone()
        assert remaining is None, f"temporary database {name} was not dropped"


@pytest.fixture(autouse=True)
def _reset_dependency_overrides():
    yield

    from backend.main import app

    app.dependency_overrides.clear()
