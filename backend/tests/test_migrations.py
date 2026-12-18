from datetime import date
from decimal import Decimal
from uuid import uuid4

import psycopg
import pytest
from psycopg import errors as pg_errors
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


def test_balances_migration_constraints_and_downgrade(
    create_temp_database, run_alembic
):
    database_url = create_temp_database()
    previous = run_alembic(["upgrade", "a12f54bc8901"], database_url)
    assert previous.returncode == 0, previous.stderr

    user_id, other_user_id = uuid4(), uuid4()
    category_id, cash_id, bank_id, other_account_id, movement_id = (
        uuid4(),
        uuid4(),
        uuid4(),
        uuid4(),
        uuid4(),
    )
    parsed = make_url(database_url)
    connect_kwargs = {
        "host": parsed.host,
        "port": parsed.port,
        "user": parsed.username,
        "password": parsed.password,
        "dbname": parsed.database,
    }
    with psycopg.connect(**connect_kwargs, autocommit=True) as conn:
        for uid, email in ((user_id, "legacy@example.com"), (other_user_id, "other@example.com")):
            conn.execute(
                "INSERT INTO users (id,email,password_hash,role,created_at,active) "
                "VALUES (%s,%s,%s,%s,now(),true)",
                (uid, email, "hash", "user"),
            )
        conn.execute(
            "INSERT INTO categories (id,user_id,name) VALUES (%s,%s,%s)",
            (category_id, user_id, "Food"),
        )
        conn.execute(
            "INSERT INTO accounts (id,user_id,name,is_default) VALUES (%s,%s,%s,true)",
            (cash_id, user_id, "Efectivo"),
        )
        conn.execute(
            "INSERT INTO accounts (id,user_id,name,is_default) VALUES (%s,%s,%s,false)",
            (bank_id, user_id, "Banco"),
        )
        conn.execute(
            "INSERT INTO accounts (id,user_id,name,is_default) VALUES (%s,%s,%s,true)",
            (other_account_id, other_user_id, "Efectivo"),
        )
        conn.execute(
            "INSERT INTO movements (id,user_id,type,category_id,account_id,amount,created_at,occurred_at) "
            "VALUES (%s,%s,'expense',%s,%s,12.34,now(),'2026-12-01')",
            (movement_id, user_id, category_id, cash_id),
        )

    upgraded = run_alembic(["upgrade", "head"], database_url)
    assert upgraded.returncode == 0, upgraded.stderr

    transfer_sql = (
        "INSERT INTO movements (id,user_id,type,category_id,account_id,"
        "transfer_account_id,amount,created_at,occurred_at) "
        "VALUES (%s,%s,%s,%s,%s,%s,1,now(),'2026-12-03')"
    )
    transfer_id = uuid4()
    with psycopg.connect(**connect_kwargs, autocommit=True) as conn:
        opening = conn.execute(
            "SELECT opening_balance FROM accounts WHERE id=%s", (cash_id,)
        ).fetchone()[0]
        assert opening == Decimal("0.00")
        conn.execute(
            "UPDATE accounts SET opening_balance=150000 WHERE id=%s", (bank_id,)
        )
        conn.execute(
            transfer_sql,
            (transfer_id, user_id, "transfer", None, bank_id, cash_id),
        )
        invalid_rows = [
            (uuid4(), user_id, "transfer", category_id, bank_id, cash_id),
            (uuid4(), user_id, "transfer", None, bank_id, bank_id),
            (uuid4(), user_id, "income", None, bank_id, cash_id),
            (uuid4(), user_id, "transfer", None, bank_id, other_account_id),
        ]
        for params in invalid_rows:
            with pytest.raises(
                (pg_errors.CheckViolation, pg_errors.ForeignKeyViolation)
            ):
                conn.execute(transfer_sql, params)

    refused = run_alembic(["downgrade", "a12f54bc8901"], database_url)
    assert refused.returncode != 0
    assert "transfer movements exist" in refused.stderr

    with psycopg.connect(**connect_kwargs, autocommit=True) as conn:
        conn.execute("DELETE FROM movements WHERE id=%s", (transfer_id,))

    downgraded = run_alembic(["downgrade", "a12f54bc8901"], database_url)
    assert downgraded.returncode == 0, downgraded.stderr
    with psycopg.connect(**connect_kwargs) as conn:
        account_columns = {
            row[0]
            for row in conn.execute(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name='accounts'"
            )
        }
        assert "opening_balance" not in account_columns
        labels = [
            row[0]
            for row in conn.execute(
                "SELECT e.enumlabel FROM pg_enum e "
                "JOIN pg_type t ON t.oid=e.enumtypid "
                "WHERE t.typname='movementtype' ORDER BY e.enumsortorder"
            )
        ]
        assert labels == ["income", "expense"]
        category_nullable = conn.execute(
            "SELECT is_nullable FROM information_schema.columns "
            "WHERE table_name='movements' AND column_name='category_id'"
        ).fetchone()[0]
        assert category_nullable == "NO"
        assert conn.execute("SELECT count(*) FROM movements").fetchone()[0] == 1

    reupgraded = run_alembic(["upgrade", "head"], database_url)
    assert reupgraded.returncode == 0, reupgraded.stderr
