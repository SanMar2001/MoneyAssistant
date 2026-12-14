"""add owner-scoped accounts and associate movements

Revision ID: a12f54bc8901
Revises: 57a9a9ae0a94
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "a12f54bc8901"
down_revision: str | Sequence[str] | None = "57a9a9ae0a94"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "accounts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column(
            "is_default", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("id", "user_id", name="uq_accounts_id_user_id"),
        sa.UniqueConstraint("user_id", "name", name="uq_accounts_user_id_name"),
    )
    op.create_index("ix_accounts_user_id", "accounts", ["user_id"])
    op.add_column("movements", sa.Column("account_id", sa.Uuid(), nullable=True))

    # Provision one cash account per existing owner and preserve the exact
    # historical movement rows by linking them to that owner's cash account.
    op.execute(
        """INSERT INTO accounts (id, user_id, name, is_default)
           SELECT gen_random_uuid(), users.id, 'Efectivo', true FROM users"""
    )
    op.execute(
        """UPDATE movements AS movement SET account_id = account.id
           FROM accounts AS account
           WHERE account.user_id = movement.user_id AND account.is_default = true"""
    )
    op.alter_column("movements", "account_id", nullable=False)
    op.create_foreign_key(
        "fk_movements_account_owner",
        "movements",
        "accounts",
        ["account_id", "user_id"],
        ["id", "user_id"],
        ondelete="RESTRICT",
    )
    op.create_index("ix_movements_account_id", "movements", ["account_id"])


def downgrade() -> None:
    bind = op.get_bind()
    custom_accounts = bind.execute(
        sa.text("SELECT count(*) FROM accounts WHERE is_default = false")
    ).scalar_one()
    if custom_accounts:
        raise RuntimeError(
            "Cannot downgrade accounts while user-created accounts exist; "
            "export or remove them before retrying."
        )
    op.drop_index("ix_movements_account_id", table_name="movements")
    op.drop_constraint("fk_movements_account_owner", "movements", type_="foreignkey")
    op.drop_column("movements", "account_id")
    op.drop_index("ix_accounts_user_id", table_name="accounts")
    op.drop_table("accounts")
