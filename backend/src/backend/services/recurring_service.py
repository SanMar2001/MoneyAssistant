import calendar
from datetime import UTC, date, datetime
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from backend.exceptions.account import AccountNotFoundError
from backend.exceptions.movement import InvalidCategoryError
from backend.exceptions.recurring import InvalidRecurringMovementError
from backend.models.account import Account
from backend.models.category import Category
from backend.models.movement import Movement, MovementType
from backend.models.recurring_movement import RecurringMovement
from backend.schemas.recurring import (
    RecurringMovementCreate,
    RecurringMovementUpdate,
)
from backend.services.money import SUPPORTED_CURRENCY, normalize_positive_amount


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


async def _ensure_owned_account(
    db: AsyncSession, user_id: UUID, account_id: UUID
) -> None:
    account = await db.scalar(
        select(Account.id).where(
            Account.id == account_id,
            Account.user_id == user_id,
        )
    )
    if account is None:
        raise AccountNotFoundError


async def _get_active_template(
    db: AsyncSession, user_id: UUID, recurring_id: UUID
) -> RecurringMovement | None:
    return await db.scalar(
        select(RecurringMovement).where(
            RecurringMovement.id == recurring_id,
            RecurringMovement.user_id == user_id,
            RecurringMovement.deleted_at.is_(None),
        )
    )


def _validate_schedule(start_date: date, end_date: date | None) -> None:
    if end_date is not None and end_date < start_date:
        raise InvalidRecurringMovementError


def _scheduled_dates(template: RecurringMovement, today: date) -> list[date]:
    cutoff = today
    if template.end_date is not None and template.end_date < cutoff:
        cutoff = template.end_date
    if cutoff < template.start_date:
        return []

    dates: list[date] = []
    offset = 0
    while True:
        total_months = (
            template.start_date.year * 12
            + (template.start_date.month - 1)
            + offset
        )
        year, month_index = divmod(total_months, 12)
        month = month_index + 1
        day = min(
            template.start_date.day, calendar.monthrange(year, month)[1]
        )
        occurrence = date(year, month, day)
        if occurrence > cutoff:
            break
        dates.append(occurrence)
        offset += 1
    return dates


async def create_recurring_movement(
    db: AsyncSession,
    user_id: UUID,
    data: RecurringMovementCreate,
) -> RecurringMovement:
    if data.type is MovementType.TRANSFER:
        raise InvalidRecurringMovementError
    _validate_schedule(data.start_date, data.end_date)
    amount = normalize_positive_amount(data.amount)
    await _ensure_owned_category(db, user_id, data.category_id)
    await _ensure_owned_account(db, user_id, data.account_id)

    template = RecurringMovement(
        user_id=user_id,
        type=data.type,
        category_id=data.category_id,
        account_id=data.account_id,
        amount=amount,
        description=data.description,
        start_date=data.start_date,
        end_date=data.end_date,
    )
    db.add(template)
    await db.commit()
    await db.refresh(template)
    return template


async def list_recurring_movements(
    db: AsyncSession, user_id: UUID
) -> list[RecurringMovement]:
    result = await db.execute(
        select(RecurringMovement)
        .where(
            RecurringMovement.user_id == user_id,
            RecurringMovement.deleted_at.is_(None),
        )
        .order_by(RecurringMovement.start_date.desc(), RecurringMovement.id)
    )
    return list(result.scalars().all())


async def get_recurring_movement(
    db: AsyncSession, user_id: UUID, recurring_id: UUID
) -> RecurringMovement | None:
    return await _get_active_template(db, user_id, recurring_id)


async def update_recurring_movement(
    db: AsyncSession,
    user_id: UUID,
    recurring_id: UUID,
    data: RecurringMovementUpdate,
) -> RecurringMovement | None:
    template = await _get_active_template(db, user_id, recurring_id)
    if template is None:
        return None

    changes = data.model_dump(exclude_unset=True)
    # Validate every change before mutating so a failed PATCH leaves the row
    # untouched even in the request's session.
    normalized_amount = (
        normalize_positive_amount(changes["amount"])
        if "amount" in changes
        else None
    )
    if "category_id" in changes:
        await _ensure_owned_category(db, user_id, changes["category_id"])
    if "account_id" in changes:
        await _ensure_owned_account(db, user_id, changes["account_id"])
    if "end_date" in changes:
        _validate_schedule(template.start_date, changes["end_date"])

    if "category_id" in changes:
        template.category_id = changes["category_id"]
    if "account_id" in changes:
        template.account_id = changes["account_id"]
    if normalized_amount is not None:
        template.amount = normalized_amount
    if "description" in changes:
        template.description = changes["description"]
    if "end_date" in changes:
        template.end_date = changes["end_date"]
    await db.commit()
    await db.refresh(template)
    return template


async def deactivate_recurring_movement(
    db: AsyncSession, user_id: UUID, recurring_id: UUID
) -> bool:
    template = await _get_active_template(db, user_id, recurring_id)
    if template is None:
        return False

    generated = await db.scalar(
        select(Movement.id)
        .where(
            Movement.user_id == user_id,
            Movement.recurring_movement_id == template.id,
        )
        .limit(1)
    )
    if generated is None:
        # Unused templates are hard-deleted so deactivated rows do not keep
        # blocking category/account deletion through foreign keys.
        await db.delete(template)
    else:
        template.deleted_at = datetime.now(UTC)
    await db.commit()
    return True


async def _missing_occurrences(
    db: AsyncSession, user_id: UUID, today: date | None
) -> list[tuple[RecurringMovement, date]]:
    """Due occurrences not materialized yet; shared by the count and generation."""
    today = today or date.today()  # noqa: DTZ011 - match movement occurred_at default.
    templates = await db.scalars(
        select(RecurringMovement)
        .where(
            RecurringMovement.user_id == user_id,
            RecurringMovement.deleted_at.is_(None),
        )
        .order_by(RecurringMovement.start_date, RecurringMovement.id)
    )
    templates = list(templates.all())
    if not templates:
        return []

    existing_result = await db.execute(
        select(
            Movement.recurring_movement_id,
            Movement.scheduled_occurrence_date,
        ).where(
            Movement.user_id == user_id,
            Movement.recurring_movement_id.is_not(None),
        )
    )
    existing = {
        (recurring_id, occurrence_date)
        for recurring_id, occurrence_date in existing_result
    }

    return [
        (template, occurrence)
        for template in templates
        for occurrence in _scheduled_dates(template, today)
        if (template.id, occurrence) not in existing
    ]


async def count_due_movements(
    db: AsyncSession, user_id: UUID, today: date | None = None
) -> int:
    return len(await _missing_occurrences(db, user_id, today))


async def generate_due_movements(
    db: AsyncSession,
    user_id: UUID,
    today: date | None = None,
) -> list[Movement]:
    now = datetime.now(UTC)
    rows = [
        {
            "id": uuid4(),
            "user_id": user_id,
            "type": template.type,
            "category_id": template.category_id,
            "account_id": template.account_id,
            "transfer_account_id": None,
            "description": template.description,
            "amount": template.amount,
            "currency": SUPPORTED_CURRENCY,
            "occurred_at": occurrence,
            "created_at": now,
            "recurring_movement_id": template.id,
            "scheduled_occurrence_date": occurrence,
        }
        for template, occurrence in await _missing_occurrences(
            db, user_id, today
        )
    ]
    if not rows:
        return []

    result = await db.execute(
        pg_insert(Movement)
        .values(rows)
        .on_conflict_do_nothing(constraint="uq_movements_recurring_occurrence")
        .returning(Movement.id)
    )
    inserted_ids = list(result.scalars().all())
    await db.commit()
    if not inserted_ids:
        return []

    movements = await db.scalars(
        select(Movement)
        .where(Movement.id.in_(inserted_ids))
        .order_by(Movement.occurred_at, Movement.id)
    )
    return list(movements.all())
