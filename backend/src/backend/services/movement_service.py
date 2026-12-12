from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.exceptions.movement import (
    InvalidAmountError,
    InvalidCategoryError,
    InvalidCurrencyError,
    MovementNotFoundError,
)
from backend.models.category import Category
from backend.models.movement import Movement
from backend.schemas.movement import MovementCreate, MovementUpdate

MONEY_QUANTUM = Decimal("0.01")
MAX_AMOUNT = Decimal("999999999999.99")  # NUMERIC(14, 2) bound.

# Single-currency application for now (ADR-0002); multi-currency needs a
# deliberate conversion/aggregation design first.
SUPPORTED_CURRENCY = "COP"


def _normalize_amount(value: Decimal) -> Decimal:
    if not value.is_finite():
        raise InvalidAmountError
    try:
        amount = value.quantize(MONEY_QUANTUM, rounding=ROUND_HALF_UP)
    except InvalidOperation:
        raise InvalidAmountError  # noqa: B904
    if amount <= 0 or amount > MAX_AMOUNT:
        raise InvalidAmountError
    return amount


def _validate_currency(value: str) -> str:
    if value != SUPPORTED_CURRENCY:
        raise InvalidCurrencyError
    return value


async def _ensure_owned_category(
    db: AsyncSession,
    user_id: UUID,
    category_id: UUID,
) -> None:
    # Same error for foreign and unknown ids so existence is not leaked.
    category = await db.scalar(
        select(Category.id).where(
            Category.id == category_id,
            Category.user_id == user_id,
        )
    )
    if category is None:
        raise InvalidCategoryError


async def _get_active_movement(
    db: AsyncSession,
    user_id: UUID,
    movement_id: UUID,
) -> Movement:
    movement = await db.scalar(
        select(Movement).where(
            Movement.id == movement_id,
            Movement.user_id == user_id,
            Movement.deleted_at.is_(None),
        )
    )
    if movement is None:
        raise MovementNotFoundError
    return movement


async def create_movement(
    db: AsyncSession,
    user_id: UUID,
    data: MovementCreate,
) -> Movement:
    amount = _normalize_amount(data.amount)
    currency = _validate_currency(data.currency)
    await _ensure_owned_category(db, user_id, data.category_id)

    movement = Movement(
        user_id=user_id,
        type=data.type,
        category_id=data.category_id,
        description=data.description,
        amount=amount,
        currency=currency,
        occurred_at=data.occurred_at,
    )

    db.add(movement)
    await db.commit()
    await db.refresh(movement)

    return movement


async def list_movements(
    db: AsyncSession,
    user_id: UUID,
) -> list[Movement]:
    result = await db.execute(
        select(Movement)
        .where(
            Movement.user_id == user_id,
            Movement.deleted_at.is_(None),
        )
        .order_by(Movement.occurred_at.desc(), Movement.created_at.desc())
    )
    return list(result.scalars().all())


async def update_movement(
    db: AsyncSession,
    user_id: UUID,
    movement_id: UUID,
    data: MovementUpdate,
) -> Movement:
    movement = await _get_active_movement(db, user_id, movement_id)
    changes = data.model_dump(exclude_unset=True)

    # Validate every change before mutating so a failed PATCH leaves the row
    # untouched even in the request's session.
    if "category_id" in changes:
        await _ensure_owned_category(db, user_id, changes["category_id"])
    if "amount" in changes:
        changes["amount"] = _normalize_amount(changes["amount"])
    if "currency" in changes:
        changes["currency"] = _validate_currency(changes["currency"])

    for field, value in changes.items():
        setattr(movement, field, value)

    await db.commit()
    await db.refresh(movement)

    return movement


async def delete_movement(
    db: AsyncSession,
    user_id: UUID,
    movement_id: UUID,
) -> Movement:
    movement = await _get_active_movement(db, user_id, movement_id)
    movement.deleted_at = datetime.now(UTC)
    await db.commit()

    return movement
