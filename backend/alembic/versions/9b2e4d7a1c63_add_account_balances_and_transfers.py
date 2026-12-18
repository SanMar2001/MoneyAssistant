"""add account opening balances, transfers and nullable category

Revision ID: 9b2e4d7a1c63
Revises: a12f54bc8901
Create Date: 2026-12-17
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "9b2e4d7a1c63"
down_revision: str | Sequence[str] | None = "a12f54bc8901"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "accounts",
        sa.Column(
            "opening_balance",
            sa.Numeric(precision=14, scale=2),
            server_default=sa.text("0"),
            nullable=False,
        ),
    )

    # The new enum value must be committed before a constraint can reference it.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE movementtype ADD VALUE IF NOT EXISTS 'transfer'")

    op.alter_column(
        "movements",
        "category_id",
        existing_type=sa.Uuid(),
        nullable=True,
    )
    op.add_column(
        "movements",
        sa.Column("transfer_account_id", sa.Uuid(), nullable=True),
    )
    op.create_foreign_key(
        "fk_movements_transfer_account_owner",
        "movements",
        "accounts",
        ["transfer_account_id", "user_id"],
        ["id", "user_id"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        "ck_movements_type_shape",
        "movements",
        "(type = 'transfer' AND transfer_account_id IS NOT NULL "
        "AND category_id IS NULL) OR (type IN ('income', 'expense') "
        "AND transfer_account_id IS NULL AND category_id IS NOT NULL)",
    )
    op.create_check_constraint(
        "ck_movements_transfer_accounts_differ",
        "movements",
        "transfer_account_id IS NULL OR transfer_account_id <> account_id",
    )


def downgrade() -> None:
    bind = op.get_bind()
    transfers = bind.execute(
        sa.text("SELECT count(*) FROM movements WHERE type = 'transfer'")
    ).scalar_one()
    if transfers:
        raise RuntimeError(
            "Cannot downgrade while transfer movements exist; delete or "
            "reclassify them before retrying."
        )

    op.drop_constraint(
        "ck_movements_transfer_accounts_differ", "movements", type_="check"
    )
    op.drop_constraint("ck_movements_type_shape", "movements", type_="check")
    op.drop_constraint(
        "fk_movements_transfer_account_owner", "movements", type_="foreignkey"
    )
    op.drop_column("movements", "transfer_account_id")
    op.alter_column(
        "movements",
        "category_id",
        existing_type=sa.Uuid(),
        nullable=False,
    )
    op.drop_column("accounts", "opening_balance")

    # PostgreSQL cannot remove a value from an enum; recreate the type.
    op.execute("ALTER TYPE movementtype RENAME TO movementtype_old")
    op.execute("CREATE TYPE movementtype AS ENUM ('income', 'expense')")
    op.execute(
        "ALTER TABLE movements ALTER COLUMN type TYPE movementtype "
        "USING type::text::movementtype"
    )
    op.execute("DROP TYPE movementtype_old")
