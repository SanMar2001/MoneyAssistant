from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from backend.exceptions.category import (
    CategoryAlreadyExistsError,
    CategoryHasMovementsError,
)
from backend.models.category import Category
from backend.models.movement import Movement
from backend.models.recurring_movement import RecurringMovement
from backend.schemas.category import CategoryCreate, CategoryUpdate


async def create_category(
    db: AsyncSession,
    user_id: UUID,
    data: CategoryCreate,
) -> Category:
    category = Category(user_id=user_id, name=data.name)

    db.add(category)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise CategoryAlreadyExistsError  # noqa: B904
    await db.refresh(category)

    return category


async def list_categories(
    db: AsyncSession,
    user_id: UUID,
) -> list[Category]:
    result = await db.execute(
        select(Category)
        .where(Category.user_id == user_id)
        .order_by(Category.name)
    )
    return list(result.scalars().all())


async def update_category(
    db: AsyncSession,
    user_id: UUID,
    category_id: UUID,
    data: CategoryUpdate,
) -> Category | None:
    result = await db.execute(
        select(Category).where(
            Category.id == category_id,
            Category.user_id == user_id,
        )
    )
    category = result.scalar_one_or_none()

    if category is None:
        return None

    category.name = data.name
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise CategoryAlreadyExistsError  # noqa: B904
    await db.refresh(category)

    return category


async def delete_category(
    db: AsyncSession,
    user_id: UUID,
    category_id: UUID,
) -> bool:
    result = await db.execute(
        select(Category).where(
            Category.id == category_id,
            Category.user_id == user_id,
        )
    )
    category = result.scalar_one_or_none()

    if category is None:
        return False

    # The FK is ON DELETE RESTRICT and intentionally covers soft-deleted
    # movements too: their category reference is part of the audit history.
    referenced = await db.scalar(
        select(Movement.id)
        .where(Movement.category_id == category_id)
        .limit(1)
    )
    active_template = await db.scalar(
        select(RecurringMovement.id)
        .where(
            RecurringMovement.category_id == category_id,
            RecurringMovement.deleted_at.is_(None),
        )
        .limit(1)
    )
    if referenced is not None or active_template is not None:
        raise CategoryHasMovementsError

    await db.delete(category)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise CategoryHasMovementsError  # noqa: B904

    return True
