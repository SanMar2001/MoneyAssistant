from datetime import UTC, date, datetime
from decimal import Decimal
from enum import Enum
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy import (
    CHAR,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Numeric,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.models import Base

if TYPE_CHECKING:
    from backend.models.category import Category


class MovementType(str, Enum):
    INCOME = "income"
    EXPENSE = "expense"
    TRANSFER = "transfer"


class Movement(Base):
    __tablename__ = "movements"
    __table_args__ = (
        Index("ix_movements_user_id_occurred_at", "user_id", "occurred_at"),
        ForeignKeyConstraint(
            ["account_id", "user_id"],
            ["accounts.id", "accounts.user_id"],
            name="fk_movements_account_owner",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["transfer_account_id", "user_id"],
            ["accounts.id", "accounts.user_id"],
            name="fk_movements_transfer_account_owner",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["recurring_movement_id", "user_id"],
            ["recurring_movements.id", "recurring_movements.user_id"],
            name="fk_movements_recurring_movement_owner",
            ondelete="RESTRICT",
        ),
        UniqueConstraint(
            "recurring_movement_id",
            "scheduled_occurrence_date",
            name="uq_movements_recurring_occurrence",
        ),
        CheckConstraint(
            "(type = 'transfer' AND transfer_account_id IS NOT NULL "
            "AND category_id IS NULL) OR (type IN ('income', 'expense') "
            "AND transfer_account_id IS NULL AND category_id IS NOT NULL)",
            name="ck_movements_type_shape",
        ),
        CheckConstraint(
            "transfer_account_id IS NULL OR transfer_account_id <> account_id",
            name="ck_movements_transfer_accounts_differ",
        ),
        CheckConstraint(
            "(recurring_movement_id IS NULL "
            "AND scheduled_occurrence_date IS NULL) OR "
            "(recurring_movement_id IS NOT NULL "
            "AND scheduled_occurrence_date IS NOT NULL)",
            name="ck_movements_recurring_shape",
        ),
    )

    id: Mapped[UUID] = mapped_column(
        primary_key=True,
        default=uuid4,
    )

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id"),
        nullable=False,
        index=True,
    )

    type: Mapped[MovementType] = mapped_column(
        SQLEnum(
            MovementType,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
    )

    category_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("categories.id", ondelete="RESTRICT"),
        nullable=True,
    )

    account_id: Mapped[UUID] = mapped_column(nullable=False, index=True)

    transfer_account_id: Mapped[UUID | None] = mapped_column(nullable=True)

    recurring_movement_id: Mapped[UUID | None] = mapped_column(nullable=True)

    scheduled_occurrence_date: Mapped[date | None] = mapped_column(
        Date,
        nullable=True,
    )

    category: Mapped["Category | None"] = relationship(
        back_populates="movements",
    )

    description: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )

    amount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2),
        nullable=False,
    )

    currency: Mapped[str] = mapped_column(
        CHAR(3),
        nullable=False,
        default="COP",
        server_default=text("'COP'"),
    )

    occurred_at: Mapped[date] = mapped_column(
        Date,
        nullable=False,
        default=date.today,
    )

    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
    )
