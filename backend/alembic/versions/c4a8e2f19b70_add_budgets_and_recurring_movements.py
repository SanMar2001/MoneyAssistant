"""add budgets and recurring movements

Revision ID: c4a8e2f19b70
Revises: 9b2e4d7a1c63
Create Date: 2026-12-18
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "c4a8e2f19b70"
down_revision: str | Sequence[str] | None = "9b2e4d7a1c63"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_unique_constraint(
        "uq_categories_id_user_id", "categories", ["id", "user_id"]
    )

    op.create_table(
        "budgets",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("category_id", sa.Uuid(), nullable=False),
        sa.Column("period", sa.String(length=7), nullable=False),
        sa.Column("amount", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(
            ["category_id", "user_id"],
            ["categories.id", "categories.user_id"],
            name="fk_budgets_category_owner",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id",
            "category_id",
            "period",
            name="uq_budgets_user_id_category_id_period",
        ),
        sa.CheckConstraint("amount > 0", name="ck_budgets_amount_positive"),
        sa.CheckConstraint(
            "amount <= 999999999999.99", name="ck_budgets_amount_max"
        ),
        sa.CheckConstraint(
            "period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'",
            name="ck_budgets_period_format",
        ),
    )
    op.create_index("ix_budgets_user_id", "budgets", ["user_id"])

    movement_type = postgresql.ENUM(
        "income", "expense", name="movementtype", create_type=False
    )
    op.create_table(
        "recurring_movements",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("type", movement_type, nullable=False),
        sa.Column("category_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("amount", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("description", sa.String(length=255), nullable=True),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(
            ["category_id", "user_id"],
            ["categories.id", "categories.user_id"],
            name="fk_recurring_movements_category_owner",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["account_id", "user_id"],
            ["accounts.id", "accounts.user_id"],
            name="fk_recurring_movements_account_owner",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "id", "user_id", name="uq_recurring_movements_id_user_id"
        ),
        sa.CheckConstraint(
            "type IN ('income', 'expense')",
            name="ck_recurring_movements_type",
        ),
        sa.CheckConstraint(
            "amount > 0", name="ck_recurring_movements_amount_positive"
        ),
        sa.CheckConstraint(
            "amount <= 999999999999.99",
            name="ck_recurring_movements_amount_max",
        ),
        sa.CheckConstraint(
            "end_date IS NULL OR end_date >= start_date",
            name="ck_recurring_movements_date_range",
        ),
    )
    op.create_index(
        "ix_recurring_movements_user_id", "recurring_movements", ["user_id"]
    )

    op.add_column(
        "movements",
        sa.Column("recurring_movement_id", sa.Uuid(), nullable=True),
    )
    op.add_column(
        "movements",
        sa.Column("scheduled_occurrence_date", sa.Date(), nullable=True),
    )
    op.create_foreign_key(
        "fk_movements_recurring_movement_owner",
        "movements",
        "recurring_movements",
        ["recurring_movement_id", "user_id"],
        ["id", "user_id"],
        ondelete="RESTRICT",
    )
    op.create_unique_constraint(
        "uq_movements_recurring_occurrence",
        "movements",
        ["recurring_movement_id", "scheduled_occurrence_date"],
    )
    op.create_check_constraint(
        "ck_movements_recurring_shape",
        "movements",
        "(recurring_movement_id IS NULL AND scheduled_occurrence_date IS NULL) "
        "OR (recurring_movement_id IS NOT NULL "
        "AND scheduled_occurrence_date IS NOT NULL)",
    )


def downgrade() -> None:
    bind = op.get_bind()
    budgets = bind.execute(sa.text("SELECT count(*) FROM budgets")).scalar_one()
    recurring = bind.execute(
        sa.text("SELECT count(*) FROM recurring_movements")
    ).scalar_one()
    generated = bind.execute(
        sa.text(
            "SELECT count(*) FROM movements "
            "WHERE recurring_movement_id IS NOT NULL"
        )
    ).scalar_one()
    if budgets or recurring or generated:
        raise RuntimeError(
            "Cannot downgrade while budgets or recurring movements exist; "
            "export or remove them before retrying."
        )

    op.drop_constraint(
        "ck_movements_recurring_shape", "movements", type_="check"
    )
    op.drop_constraint(
        "uq_movements_recurring_occurrence", "movements", type_="unique"
    )
    op.drop_constraint(
        "fk_movements_recurring_movement_owner",
        "movements",
        type_="foreignkey",
    )
    op.drop_column("movements", "scheduled_occurrence_date")
    op.drop_column("movements", "recurring_movement_id")
    op.drop_index(
        "ix_recurring_movements_user_id", table_name="recurring_movements"
    )
    op.drop_table("recurring_movements")
    op.drop_index("ix_budgets_user_id", table_name="budgets")
    op.drop_table("budgets")
    op.drop_constraint(
        "uq_categories_id_user_id", "categories", type_="unique"
    )
