from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from backend.exceptions.budget import BudgetAlreadyExistsError
from backend.exceptions.movement import InvalidCategoryError
from backend.models.budget import Budget
from backend.models.category import Category
from backend.models.movement import Movement, MovementType
from backend.schemas.budget import (
    BudgetCreate,
    BudgetResponse,
    BudgetUpdate,
)
from backend.services.money import (
    SUPPORTED_CURRENCY,
    ZERO,
    money,
    normalize_positive_amount,
)


async def _ensure_owned_category(
    db: AsyncSession, user_id: UUID, category_id: UUID
) -> None:
    category = await db.scalar(
        select(Category.id).where(
            Category.id == category_id,
            Category.user_id == user_id,
        )
    )
    if category is None:
        raise InvalidCategoryError


async def _spent_by_key(
    db: AsyncSession, user_id: UUID
) -> dict[tuple[UUID, str], Decimal]:
    period = func.to_char(Movement.occurred_at, "YYYY-MM")
    result = await db.execute(
        select(Movement.category_id, period, func.sum(Movement.amount))
        .where(
            Movement.user_id == user_id,
            Movement.deleted_at.is_(None),
            Movement.type == MovementType.EXPENSE,
        )
        .group_by(Movement.category_id, period)
    )
    return {
        (category_id, budget_period): money(total)
        for category_id, budget_period, total in result
        if category_id is not None
    }


def _to_response(
    budget: Budget, spent_by_key: dict[tuple[UUID, str], Decimal]
) -> BudgetResponse:
    amount = money(budget.amount)
    spent = spent_by_key.get((budget.category_id, budget.period), ZERO)
    return BudgetResponse(
        id=budget.id,
        category_id=budget.category_id,
        period=budget.period,
        amount=amount,
        spent=spent,
        remaining=money(amount - spent),
        currency=SUPPORTED_CURRENCY,
    )


async def create_budget(
    db: AsyncSession, user_id: UUID, data: BudgetCreate
) -> BudgetResponse:
    amount = normalize_positive_amount(data.amount)
    await _ensure_owned_category(db, user_id, data.category_id)
    budget = Budget(
        user_id=user_id,
        category_id=data.category_id,
        period=data.period,
        amount=amount,
    )
    db.add(budget)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise BudgetAlreadyExistsError from None
    await db.refresh(budget)
    return _to_response(budget, await _spent_by_key(db, user_id))


async def list_budgets(
    db: AsyncSession, user_id: UUID, period: str | None = None
) -> list[BudgetResponse]:
    query = select(Budget).where(Budget.user_id == user_id)
    if period is not None:
        query = query.where(Budget.period == period)
    result = await db.execute(
        query.order_by(Budget.period.desc(), Budget.category_id)
    )
    budgets = list(result.scalars().all())
    spent = await _spent_by_key(db, user_id)
    return [_to_response(budget, spent) for budget in budgets]


async def get_budget(
    db: AsyncSession, user_id: UUID, budget_id: UUID
) -> BudgetResponse | None:
    budget = await db.scalar(
        select(Budget).where(
            Budget.id == budget_id,
            Budget.user_id == user_id,
        )
    )
    if budget is None:
        return None
    return _to_response(budget, await _spent_by_key(db, user_id))


async def update_budget(
    db: AsyncSession,
    user_id: UUID,
    budget_id: UUID,
    data: BudgetUpdate,
) -> BudgetResponse | None:
    budget = await db.scalar(
        select(Budget).where(
            Budget.id == budget_id,
            Budget.user_id == user_id,
        )
    )
    if budget is None:
        return None

    changes = data.model_dump(exclude_unset=True)
    # Validate before mutating so a failed PATCH leaves the row untouched.
    normalized_amount = (
        normalize_positive_amount(changes["amount"])
        if "amount" in changes
        else None
    )
    if "category_id" in changes:
        await _ensure_owned_category(db, user_id, changes["category_id"])
        budget.category_id = changes["category_id"]
    if "period" in changes:
        budget.period = changes["period"]
    if normalized_amount is not None:
        budget.amount = normalized_amount
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise BudgetAlreadyExistsError from None
    await db.refresh(budget)
    return _to_response(budget, await _spent_by_key(db, user_id))


async def delete_budget(
    db: AsyncSession, user_id: UUID, budget_id: UUID
) -> bool:
    budget = await db.scalar(
        select(Budget).where(
            Budget.id == budget_id,
            Budget.user_id == user_id,
        )
    )
    if budget is None:
        return False
    await db.delete(budget)
    await db.commit()
    return True
