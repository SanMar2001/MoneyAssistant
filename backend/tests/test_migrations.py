from datetime import date
from decimal import Decimal
from urllib.parse import unquote, urlsplit, urlunsplit
from uuid import uuid4

import psycopg
import pytest
from psycopg import errors as pg_errors
from sqlalchemy.engine import make_url

EXPECTED_TABLES = {
    "users",
    "categories",
    "movements",
    "accounts",
    "budgets",
    "recurring_movements",
    "assistant_pending_actions",
}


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


def test_migrations_accept_percent_encoded_password(create_temp_database, run_alembic):
    parts = urlsplit(create_temp_database())
    # Same credentials with every password byte written as %XX (KI-BE-006).
    encoded = "".join(f"%{byte:02X}" for byte in unquote(parts.password).encode())
    host = parts.netloc.rpartition("@")[2]
    url = urlunsplit(parts._replace(netloc=f"{parts.username}:{encoded}@{host}"))

    # Bare boolean: pytest would print the URL, password included, on failure.
    upgraded = run_alembic(["upgrade", "head"], url).returncode == 0

    assert upgraded


def test_token_version_migration_keeps_existing_users(
    create_temp_database, run_alembic
):
    database_url = create_temp_database()
    previous = run_alembic(["upgrade", "e5b1d9c3a742"], database_url)
    assert previous.returncode == 0, previous.stderr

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
            "VALUES (%s,'legacy@example.com','hash','user',now(),true)",
            (uuid4(),),
        )

        upgraded = run_alembic(["upgrade", "f3a7c1e85d29"], database_url)
        assert upgraded.returncode == 0, upgraded.stderr
        assert conn.execute("SELECT token_version FROM users").fetchall() == [(0,)]

        downgraded = run_alembic(["downgrade", "e5b1d9c3a742"], database_url)
        assert downgraded.returncode == 0, downgraded.stderr
        columns = conn.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name = 'users'"
        ).fetchall()
        assert ("token_version",) not in columns
        assert conn.execute("SELECT email FROM users").fetchall() == [
            ("legacy@example.com",)
        ]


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


def test_budgets_recurring_migration_constraints_and_downgrade(
    create_temp_database, run_alembic
):
    database_url = create_temp_database()
    previous = run_alembic(["upgrade", "9b2e4d7a1c63"], database_url)
    assert previous.returncode == 0, previous.stderr

    user_id, other_user_id = uuid4(), uuid4()
    cat_budget, cat_rec, cat_other, cat_legacy = (
        uuid4(),
        uuid4(),
        uuid4(),
        uuid4(),
    )
    cash_id, bank_id, other_account_id = uuid4(), uuid4(), uuid4()
    legacy_movement_id = uuid4()
    parsed = make_url(database_url)
    connect_kwargs = {
        "host": parsed.host,
        "port": parsed.port,
        "user": parsed.username,
        "password": parsed.password,
        "dbname": parsed.database,
    }
    with psycopg.connect(**connect_kwargs, autocommit=True) as conn:
        for uid, email in (
            (user_id, "legacy@example.com"),
            (other_user_id, "other@example.com"),
        ):
            conn.execute(
                "INSERT INTO users (id,email,password_hash,role,created_at,active) "
                "VALUES (%s,%s,%s,%s,now(),true)",
                (uid, email, "hash", "user"),
            )
        for cid, uid, name in (
            (cat_budget, user_id, "Budget"),
            (cat_rec, user_id, "Recurring"),
            (cat_other, other_user_id, "Other"),
            (cat_legacy, user_id, "Legacy"),
        ):
            conn.execute(
                "INSERT INTO categories (id,user_id,name) VALUES (%s,%s,%s)",
                (cid, uid, name),
            )
        for aid, uid, name, is_default in (
            (cash_id, user_id, "Efectivo", True),
            (bank_id, user_id, "Banco", False),
            (other_account_id, other_user_id, "Efectivo", True),
        ):
            conn.execute(
                "INSERT INTO accounts (id,user_id,name,is_default) "
                "VALUES (%s,%s,%s,%s)",
                (aid, uid, name, is_default),
            )
        conn.execute(
            "INSERT INTO movements (id,user_id,type,category_id,account_id,"
            "amount,created_at,occurred_at) "
            "VALUES (%s,%s,'expense',%s,%s,12.34,now(),'2026-12-01')",
            (legacy_movement_id, user_id, cat_legacy, cash_id),
        )

    upgraded = run_alembic(["upgrade", "head"], database_url)
    assert upgraded.returncode == 0, upgraded.stderr

    budget_sql = (
        "INSERT INTO budgets (id,user_id,category_id,period,amount) "
        "VALUES (%s,%s,%s,%s,%s)"
    )
    recurring_sql = (
        "INSERT INTO recurring_movements (id,user_id,type,category_id,"
        "account_id,amount,start_date,end_date) "
        "VALUES (%s,%s,%s,%s,%s,%s,%s,%s)"
    )
    generated_sql = (
        "INSERT INTO movements (id,user_id,type,category_id,account_id,"
        "amount,created_at,occurred_at,recurring_movement_id,"
        "scheduled_occurrence_date) "
        "VALUES (%s,%s,%s,%s,%s,%s,now(),%s,%s,%s)"
    )
    template_id = uuid4()
    generated_id = uuid4()
    with psycopg.connect(**connect_kwargs, autocommit=True) as conn:
        legacy = conn.execute(
            "SELECT recurring_movement_id, scheduled_occurrence_date "
            "FROM movements WHERE id=%s",
            (legacy_movement_id,),
        ).fetchone()
        assert legacy == (None, None)

        conn.execute(
            budget_sql, (uuid4(), user_id, cat_budget, "2026-01", Decimal("10.00"))
        )
        with pytest.raises(pg_errors.UniqueViolation):
            conn.execute(
                budget_sql,
                (uuid4(), user_id, cat_budget, "2026-01", Decimal("5.00")),
            )
        for invalid_budget in (
            (uuid4(), user_id, cat_budget, "2026-02", Decimal("0.00")),
            (uuid4(), user_id, cat_budget, "2026-13", Decimal("10.00")),
            (uuid4(), user_id, cat_other, "2026-01", Decimal("10.00")),
        ):
            with pytest.raises(
                (pg_errors.CheckViolation, pg_errors.ForeignKeyViolation)
            ):
                conn.execute(budget_sql, invalid_budget)
        conn.execute("DELETE FROM categories WHERE id=%s", (cat_budget,))
        assert (
            conn.execute(
                "SELECT count(*) FROM budgets WHERE user_id=%s", (user_id,)
            ).fetchone()[0]
            == 0
        )

        conn.execute(
            recurring_sql,
            (
                template_id,
                user_id,
                "expense",
                cat_rec,
                bank_id,
                Decimal("50.00"),
                date(2024, 1, 31),
                date(2024, 3, 31),
            ),
        )
        for invalid_recurring in (
            (
                uuid4(),
                user_id,
                "transfer",
                cat_rec,
                bank_id,
                Decimal("50.00"),
                date(2024, 1, 31),
                None,
            ),
            (
                uuid4(),
                user_id,
                "expense",
                cat_rec,
                bank_id,
                Decimal("50.00"),
                date(2024, 3, 31),
                date(2024, 1, 31),
            ),
            (
                uuid4(),
                user_id,
                "expense",
                cat_rec,
                bank_id,
                Decimal("0.00"),
                date(2024, 1, 31),
                None,
            ),
            (
                uuid4(),
                user_id,
                "expense",
                cat_other,
                bank_id,
                Decimal("50.00"),
                date(2024, 1, 31),
                None,
            ),
            (
                uuid4(),
                user_id,
                "expense",
                cat_rec,
                other_account_id,
                Decimal("50.00"),
                date(2024, 1, 31),
                None,
            ),
        ):
            with pytest.raises(
                (pg_errors.CheckViolation, pg_errors.ForeignKeyViolation)
            ):
                conn.execute(recurring_sql, invalid_recurring)

        conn.execute(
            generated_sql,
            (
                generated_id,
                user_id,
                "expense",
                cat_rec,
                bank_id,
                Decimal("50.00"),
                date(2024, 1, 31),
                template_id,
                date(2024, 1, 31),
            ),
        )
        with pytest.raises(pg_errors.UniqueViolation):
            conn.execute(
                generated_sql,
                (
                    uuid4(),
                    user_id,
                    "expense",
                    cat_rec,
                    bank_id,
                    Decimal("50.00"),
                    date(2024, 1, 31),
                    template_id,
                    date(2024, 1, 31),
                ),
            )
        for invalid_generated in (
            (
                uuid4(),
                user_id,
                "expense",
                cat_rec,
                bank_id,
                Decimal("50.00"),
                date(2024, 2, 29),
                template_id,
                None,
            ),
            (
                uuid4(),
                user_id,
                "expense",
                cat_rec,
                bank_id,
                Decimal("50.00"),
                date(2024, 2, 29),
                None,
                date(2024, 2, 29),
            ),
            (
                uuid4(),
                other_user_id,
                "expense",
                cat_other,
                other_account_id,
                Decimal("50.00"),
                date(2024, 2, 29),
                template_id,
                date(2024, 2, 29),
            ),
        ):
            with pytest.raises(
                (pg_errors.CheckViolation, pg_errors.ForeignKeyViolation)
            ):
                conn.execute(generated_sql, invalid_generated)
        with pytest.raises(
            (pg_errors.ForeignKeyViolation, pg_errors.RestrictViolation)
        ):
            conn.execute("DELETE FROM recurring_movements WHERE id=%s", (template_id,))

        conn.execute(
            budget_sql, (uuid4(), user_id, cat_rec, "2024-01", Decimal("10.00"))
        )

    refused = run_alembic(["downgrade", "9b2e4d7a1c63"], database_url)
    assert refused.returncode != 0
    assert "budgets or recurring movements exist" in refused.stderr

    with psycopg.connect(**connect_kwargs, autocommit=True) as conn:
        conn.execute("DELETE FROM movements WHERE id=%s", (generated_id,))
        conn.execute("DELETE FROM recurring_movements WHERE id=%s", (template_id,))
        conn.execute("DELETE FROM budgets")
    downgraded = run_alembic(["downgrade", "9b2e4d7a1c63"], database_url)
    assert downgraded.returncode == 0, downgraded.stderr
    with psycopg.connect(**connect_kwargs) as conn:
        assert "budgets" not in _tables(database_url)
        assert "recurring_movements" not in _tables(database_url)
        columns = {
            row[0]
            for row in conn.execute(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name='movements'"
            )
        }
        assert "recurring_movement_id" not in columns
        assert "scheduled_occurrence_date" not in columns
        category_constraint = conn.execute(
            "SELECT count(*) FROM pg_constraint "
            "WHERE conname='uq_categories_id_user_id'"
        ).fetchone()[0]
        assert category_constraint == 0
        assert conn.execute("SELECT count(*) FROM movements").fetchone()[0] == 1

    reupgraded = run_alembic(["upgrade", "head"], database_url)
    assert reupgraded.returncode == 0, reupgraded.stderr


def test_assistant_pending_actions_migration_constraints_and_downgrade(
    create_temp_database, run_alembic
):
    database_url = create_temp_database()
    previous = run_alembic(["upgrade", "c4a8e2f19b70"], database_url)
    assert previous.returncode == 0, previous.stderr

    user_id = uuid4()
    parsed = make_url(database_url)
    connect_kwargs = {
        "host": parsed.host,
        "port": parsed.port,
        "user": parsed.username,
        "password": parsed.password,
        "dbname": parsed.database,
    }
    with psycopg.connect(**connect_kwargs, autocommit=True) as conn:
        conn.execute(
            "INSERT INTO users (id,email,password_hash,role,created_at,active) "
            "VALUES (%s,%s,%s,%s,now(),true)",
            (user_id, "pending@example.com", "hash", "user"),
        )

    upgraded = run_alembic(["upgrade", "head"], database_url)
    assert upgraded.returncode == 0, upgraded.stderr

    insert_sql = (
        "INSERT INTO assistant_pending_actions "
        "(id,user_id,tool_name,arguments,created_at,expires_at) "
        "VALUES (%s,%s,%s,%s::jsonb,now(),now()+interval '10 min')"
    )
    action_id = uuid4()
    with psycopg.connect(**connect_kwargs, autocommit=True) as conn:
        conn.execute(
            insert_sql,
            (action_id, user_id, "create_movement", '{"amount":"10.00"}'),
        )
        with pytest.raises(pg_errors.CheckViolation):
            conn.execute(
                insert_sql,
                (uuid4(), user_id, "create_movement", '["not-object"]'),
            )
        with pytest.raises(pg_errors.ForeignKeyViolation):
            conn.execute(
                insert_sql,
                (uuid4(), uuid4(), "create_movement", "{}"),
            )

    refused = run_alembic(["downgrade", "c4a8e2f19b70"], database_url)
    assert refused.returncode != 0
    assert "assistant pending actions exist" in refused.stderr

    with psycopg.connect(**connect_kwargs, autocommit=True) as conn:
        conn.execute(
            "DELETE FROM assistant_pending_actions WHERE id=%s", (action_id,)
        )
    downgraded = run_alembic(["downgrade", "c4a8e2f19b70"], database_url)
    assert downgraded.returncode == 0, downgraded.stderr
    assert "assistant_pending_actions" not in _tables(database_url)

    reupgraded = run_alembic(["upgrade", "head"], database_url)
    assert reupgraded.returncode == 0, reupgraded.stderr
    assert "assistant_pending_actions" in _tables(database_url)
