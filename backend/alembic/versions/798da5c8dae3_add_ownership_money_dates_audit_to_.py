"""add ownership money dates audit to categories and movements

Revision ID: 798da5c8dae3
Revises: 072ae66ec1ce
Create Date: 2026-12-11 16:30:23.878523

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "798da5c8dae3"
down_revision: str | Sequence[str] | None = "072ae66ec1ce"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _assert_empty(table: str) -> None:
    """Fail loudly if a table already has rows.

    ``user_id`` is NOT NULL and there is no automatic way to decide which user
    owns an existing row, so require a manual backfill instead of guessing.
    """
    bind = op.get_bind()
    count = bind.execute(sa.text(f"SELECT count(*) FROM {table}")).scalar_one()
    if count:
        raise RuntimeError(
            f"Cannot add NOT NULL user_id to non-empty table '{table}' "
            f"({count} row(s) found). Backfill {table}.user_id manually, "
            "then re-run this migration."
        )


def upgrade() -> None:
    """Upgrade schema."""
    _assert_empty("categories")
    _assert_empty("movements")

    op.add_column("categories", sa.Column("user_id", sa.Uuid(), nullable=False))
    op.drop_constraint("categories_name_key", "categories", type_="unique")
    op.create_index(
        "ix_categories_user_id", "categories", ["user_id"], unique=False
    )
    op.create_unique_constraint(
        "uq_categories_user_id_name", "categories", ["user_id", "name"]
    )
    op.create_foreign_key(
        "fk_categories_user_id_users",
        "categories",
        "users",
        ["user_id"],
        ["id"],
    )

    op.add_column("movements", sa.Column("user_id", sa.Uuid(), nullable=False))
    op.add_column(
        "movements",
        sa.Column(
            "currency",
            sa.CHAR(length=3),
            server_default=sa.text("'COP'"),
            nullable=False,
        ),
    )
    op.add_column(
        "movements", sa.Column("occurred_at", sa.Date(), nullable=True)
    )
    op.add_column(
        "movements",
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )

    # Backfill the event date from the record timestamp before enforcing NOT NULL.
    op.execute("UPDATE movements SET occurred_at = created_at::date")
    op.alter_column(
        "movements",
        "occurred_at",
        existing_type=sa.Date(),
        nullable=False,
    )

    op.alter_column(
        "movements",
        "amount",
        existing_type=sa.DOUBLE_PRECISION(precision=53),
        type_=sa.Numeric(precision=14, scale=2),
        existing_nullable=False,
        postgresql_using="amount::numeric(14, 2)",
    )

    op.create_index(
        "ix_movements_user_id", "movements", ["user_id"], unique=False
    )
    op.create_index(
        "ix_movements_user_id_occurred_at",
        "movements",
        ["user_id", "occurred_at"],
        unique=False,
    )
    op.create_foreign_key(
        "fk_movements_user_id_users",
        "movements",
        "users",
        ["user_id"],
        ["id"],
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(
        "fk_movements_user_id_users", "movements", type_="foreignkey"
    )
    op.drop_index("ix_movements_user_id_occurred_at", table_name="movements")
    op.drop_index("ix_movements_user_id", table_name="movements")
    op.alter_column(
        "movements",
        "amount",
        existing_type=sa.Numeric(precision=14, scale=2),
        type_=sa.DOUBLE_PRECISION(precision=53),
        existing_nullable=False,
        postgresql_using="amount::double precision",
    )
    op.drop_column("movements", "deleted_at")
    op.drop_column("movements", "occurred_at")
    op.drop_column("movements", "currency")
    op.drop_column("movements", "user_id")

    op.drop_constraint(
        "fk_categories_user_id_users", "categories", type_="foreignkey"
    )
    op.drop_constraint(
        "uq_categories_user_id_name", "categories", type_="unique"
    )
    op.drop_index("ix_categories_user_id", table_name="categories")
    op.create_unique_constraint("categories_name_key", "categories", ["name"])
    op.drop_column("categories", "user_id")
