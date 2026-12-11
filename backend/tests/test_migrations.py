import psycopg
from sqlalchemy.engine import make_url

EXPECTED_TABLES = {"users", "categories", "movements"}


def _tables(database_url: str) -> set[str]:
    parsed = make_url(database_url)
    with psycopg.connect(
        host=parsed.host,
        port=parsed.port,
        user=parsed.username,
        password=parsed.password,
        dbname=parsed.database,
        autocommit=True,
        connect_timeout=5,
    ) as conn:
        rows = conn.execute(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
        ).fetchall()
    return {row[0] for row in rows}


def test_migration_upgrade_and_downgrade(create_temp_database, run_alembic):
    database_url = create_temp_database()
    assert not EXPECTED_TABLES & _tables(database_url)

    upgrade = run_alembic(["upgrade", "head"], database_url)
    assert upgrade.returncode == 0, upgrade.stderr
    assert EXPECTED_TABLES <= _tables(database_url)

    downgrade = run_alembic(["downgrade", "base"], database_url)
    assert downgrade.returncode == 0, downgrade.stderr
    assert not EXPECTED_TABLES & _tables(database_url)
