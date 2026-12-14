from datetime import date
from decimal import Decimal
from uuid import uuid4

import psycopg
from sqlalchemy.engine import make_url

EXPECTED_TABLES = {"users", "categories", "movements", "accounts"}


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


def test_accounts_migration_backfills_existing_movements(
    create_temp_database, run_alembic
):
    database_url = create_temp_database()
    previous = run_alembic(["upgrade", "57a9a9ae0a94"], database_url)
    assert previous.returncode == 0, previous.stderr

    user_id, category_id, movement_id = uuid4(), uuid4(), uuid4()
    parsed = make_url(database_url)
    with psycopg.connect(
        host=parsed.host,
        port=parsed.port,
        user=parsed.username,
        password=parsed.password,
        dbname=parsed.database,
        autocommit=True,
    ) as conn:
        conn.execute(
            "INSERT INTO users (id,email,password_hash,role,created_at,active) "
            "VALUES (%s,%s,%s,%s,now(),true)",
            (user_id, "legacy@example.com", "hash", "user"),
        )
        conn.execute(
            "INSERT INTO categories (id,user_id,name) VALUES (%s,%s,%s)",
            (category_id, user_id, "Food"),
        )
        conn.execute(
            "INSERT INTO movements (id,user_id,type,category_id,amount,created_at,occurred_at) "
            "VALUES (%s,%s,'expense',%s,12.34,now(),'2026-12-01')",
            (movement_id, user_id, category_id),
        )

    upgraded = run_alembic(["upgrade", "head"], database_url)
    assert upgraded.returncode == 0, upgraded.stderr
    with psycopg.connect(
        host=parsed.host,
        port=parsed.port,
        user=parsed.username,
        password=parsed.password,
        dbname=parsed.database,
    ) as conn:
        account = conn.execute(
            "SELECT id,name,is_default FROM accounts WHERE user_id=%s", (user_id,)
        ).fetchone()
        movement = conn.execute(
            "SELECT account_id,amount,occurred_at FROM movements WHERE id=%s",
            (movement_id,),
        ).fetchone()
    assert account[1:] == ("Efectivo", True)
    assert movement == (account[0], Decimal("12.34"), date(2026, 12, 1))

    bank_id = uuid4()
    with psycopg.connect(
        host=parsed.host,
        port=parsed.port,
        user=parsed.username,
        password=parsed.password,
        dbname=parsed.database,
        autocommit=True,
    ) as conn:
        conn.execute(
            "INSERT INTO accounts (id,user_id,name,is_default) VALUES (%s,%s,%s,false)",
            (bank_id, user_id, "Banco"),
        )
    refused_downgrade = run_alembic(["downgrade", "57a9a9ae0a94"], database_url)
    assert refused_downgrade.returncode != 0
    assert "user-created accounts exist" in refused_downgrade.stderr
    assert "accounts" in _tables(database_url)
