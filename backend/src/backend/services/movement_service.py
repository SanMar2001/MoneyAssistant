from datetime import UTC, date, datetime
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.exceptions.account import AccountNotFoundError
from backend.exceptions.movement import (
    InvalidAmountError,
    InvalidCategoryError,
    InvalidCurrencyError,
    InvalidTransferError,
    MovementNotFoundError,
)
from backend.models.account import Account
from backend.models.category import Category
from backend.models.movement import Movement, MovementType
from backend.schemas.movement import (
    CategorySummary,
    MovementCreate,
    MovementSummary,
    MovementUpdate,
    PeriodSummary,
)

MONEY_QUANTUM = Decimal("0.01")
ZERO = Decimal("0.00")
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


async def _ensure_owned_account(
    db: AsyncSession, user_id: UUID, account_id: UUID
) -> None:
    account = await db.scalar(
        select(Account.id).where(Account.id == account_id, Account.user_id == user_id)
    )
    if account is None:
        raise AccountNotFoundError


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
    await _ensure_owned_account(db, user_id, data.account_id)

    if data.type is MovementType.TRANSFER:
        if (
            data.transfer_account_id is None
            or data.transfer_account_id == data.account_id
        ):
            raise InvalidTransferError
        await _ensure_owned_account(db, user_id, data.transfer_account_id)
        category_id = None
        transfer_account_id = data.transfer_account_id
    else:
        await _ensure_owned_category(db, user_id, data.category_id)
        category_id = data.category_id
        transfer_account_id = None

    movement = Movement(
        user_id=user_id,
        type=data.type,
        category_id=category_id,
        account_id=data.account_id,
        transfer_account_id=transfer_account_id,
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
    date_from: date | None = None,
    date_to: date | None = None,
    movement_type: MovementType | None = None,
    category_id: UUID | None = None,
    account_id: UUID | None = None,
) -> list[Movement]:
    conditions = [Movement.user_id == user_id, Movement.deleted_at.is_(None)]
    if date_from is not None:
        conditions.append(Movement.occurred_at >= date_from)
    if date_to is not None:
        conditions.append(Movement.occurred_at <= date_to)
    if movement_type is not None:
        conditions.append(Movement.type == movement_type)
    if category_id is not None:
        conditions.append(Movement.category_id == category_id)
    if account_id is not None:
        # A transfer belongs to both of its accounts.
        conditions.append(
            or_(
                Movement.account_id == account_id,
                Movement.transfer_account_id == account_id,
            )
        )

    result = await db.execute(
        select(Movement)
        .where(*conditions)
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
    final_type = changes.get("type", movement.type)
    if (final_type is MovementType.TRANSFER) != (
        movement.type is MovementType.TRANSFER
    ):
        raise InvalidTransferError
    if "category_id" in changes:
        if movement.type is MovementType.TRANSFER:
            raise InvalidTransferError
        await _ensure_owned_category(db, user_id, changes["category_id"])
    if "transfer_account_id" in changes:
        if movement.type is not MovementType.TRANSFER:
            raise InvalidTransferError
        await _ensure_owned_account(db, user_id, changes["transfer_account_id"])
    if "account_id" in changes:
        await _ensure_owned_account(db, user_id, changes["account_id"])
    if movement.type is MovementType.TRANSFER:
        final_account = changes.get("account_id", movement.account_id)
        final_destination = changes.get(
            "transfer_account_id", movement.transfer_account_id
        )
        if final_destination is None or final_destination == final_account:
            raise InvalidTransferError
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


def _money(value: Decimal | None) -> Decimal:
    # Aggregates stay Decimal end-to-end; quantize is a no-op guard, not a
    # float round-trip. Only COP is supported, so sums are single-currency.
    if value is None:
        return ZERO
    return value.quantize(MONEY_QUANTUM, rounding=ROUND_HALF_UP)


async def summarize_movements(
    db: AsyncSession,
    user_id: UUID,
    date_from: date | None = None,
    date_to: date | None = None,
) -> MovementSummary:
    conditions = [
        Movement.user_id == user_id,
        Movement.deleted_at.is_(None),
        # Transfers only move money between the owner's accounts.
        Movement.type != MovementType.TRANSFER,
    ]
    if date_from is not None:
        conditions.append(Movement.occurred_at >= date_from)
    if date_to is not None:
        conditions.append(Movement.occurred_at <= date_to)

    totals_result = await db.execute(
        select(Movement.type, func.sum(Movement.amount))
        .where(*conditions)
        .group_by(Movement.type)
    )
    totals = {movement_type: total for movement_type, total in totals_result}
    total_income = _money(totals.get(MovementType.INCOME))
    total_expense = _money(totals.get(MovementType.EXPENSE))

    category_result = await db.execute(
        select(
            Movement.category_id,
            Category.name,
            Movement.type,
            func.sum(Movement.amount),
        )
        .join(Category, Category.id == Movement.category_id)
        .where(*conditions)
        .group_by(Movement.category_id, Category.name, Movement.type)
        .order_by(Category.name, Movement.type)
    )
    by_category = [
        CategorySummary(
            category_id=category_id,
            category_name=category_name,
            type=movement_type,
            total=_money(total),
        )
        for category_id, category_name, movement_type, total in category_result
    ]

    # shortcut: periods are fixed to calendar months; add a group_by option
    # when the UI needs day/week/quarter buckets.
    period_expr = func.to_char(Movement.occurred_at, "YYYY-MM")
    period_result = await db.execute(
        select(period_expr, Movement.type, func.sum(Movement.amount))
        .where(*conditions)
        .group_by(period_expr, Movement.type)
        .order_by(period_expr)
    )
    periods: dict[str, dict[MovementType, Decimal]] = {}
    for period, movement_type, total in period_result:
        periods.setdefault(period, {})[movement_type] = _money(total)
    by_period = [
        PeriodSummary(
            period=period,
            income=amounts.get(MovementType.INCOME, ZERO),
            expense=amounts.get(MovementType.EXPENSE, ZERO),
            balance=amounts.get(MovementType.INCOME, ZERO)
            - amounts.get(MovementType.EXPENSE, ZERO),
        )
        for period, amounts in periods.items()
    ]

    return MovementSummary(
        currency=SUPPORTED_CURRENCY,
        date_from=date_from,
        date_to=date_to,
        total_income=total_income,
        total_expense=total_expense,
        balance=total_income - total_expense,
        by_category=by_category,
        by_period=by_period,
    )
