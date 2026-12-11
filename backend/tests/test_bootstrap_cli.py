import os
import subprocess
import sys
from pathlib import Path

from sqlalchemy import text

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _run_bootstrap(database_url: str, *args: str):
    env = os.environ.copy()
    env["DATABASE_URL"] = database_url
    return subprocess.run(
        [sys.executable, "-m", "backend.cli.bootstrap_admin", *args],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


async def test_bootstrap_creates_one_admin_and_refuses_second(
    engine, db_session, test_database_url
):
    # Requesting db_session truncates the tables before the subprocess runs.
    first = _run_bootstrap(
        test_database_url,
        "--email",
        "admin@example.com",
        "--password",
        "ValidPass123",
    )

    assert first.returncode == 0, first.stderr

    async with engine.connect() as conn:
        admin_count = await conn.scalar(
            text("SELECT count(*) FROM users WHERE role = 'admin'")
        )
        total_count = await conn.scalar(text("SELECT count(*) FROM users"))

    assert admin_count == 1
    assert total_count == 1

    second = _run_bootstrap(
        test_database_url,
        "--email",
        "admin2@example.com",
        "--password",
        "ValidPass123",
    )

    assert second.returncode != 0
    assert "admin already exists" in second.stderr.lower()

    async with engine.connect() as conn:
        total_after = await conn.scalar(text("SELECT count(*) FROM users"))

    assert total_after == 1
