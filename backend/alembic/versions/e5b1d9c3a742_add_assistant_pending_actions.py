"""add assistant pending actions

Revision ID: e5b1d9c3a742
Revises: c4a8e2f19b70
Create Date: 2026-12-22
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "e5b1d9c3a742"
down_revision: str | Sequence[str] | None = "c4a8e2f19b70"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "assistant_pending_actions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("tool_name", sa.String(length=64), nullable=False),
        sa.Column("arguments", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint(
            "jsonb_typeof(arguments) = 'object'",
            name="ck_assistant_pending_actions_arguments_object",
        ),
    )
    op.create_index(
        "ix_assistant_pending_actions_user_id",
        "assistant_pending_actions",
        ["user_id"],
    )


def downgrade() -> None:
    bind = op.get_bind()
    pending = bind.execute(
        sa.text("SELECT count(*) FROM assistant_pending_actions")
    ).scalar_one()
    if pending:
        raise RuntimeError(
            "Cannot downgrade while assistant pending actions exist; "
            "let them expire or remove them before retrying."
        )

    op.drop_index(
        "ix_assistant_pending_actions_user_id",
        table_name="assistant_pending_actions",
    )
    op.drop_table("assistant_pending_actions")
