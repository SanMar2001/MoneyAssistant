from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from uuid import UUID

from sqlalchemy import case, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from backend.exceptions.account import (
    AccountAlreadyExistsError,
    AccountHasMovementsError,
    DefaultAccountDeletionError,
    InvalidBalanceError,
)
from backend.models.account import Account
from backend.models.movement import Movement, MovementType
from backend.models.recurring_movement import RecurringMovement
from backend.schemas.account import (
    AccountBalanceHistory,
    AccountCreate,
    AccountResponse,
    AccountUpdate,
    BalanceHistoryPoint,
)

MONEY_QUANTUM = Decimal("0.01")
ZERO = Decimal("0.00")
MAX_OPENING_BALANCE = Decimal("999999999999.99")
SUPPORTED_CURRENCY = "COP"


def _normalize_opening_balance(value: Decimal) -> Decimal:
    if not value.is_finite():
        raise InvalidBalanceError
    try:
        amount = value.quantize(MONEY_QUANTUM, rounding=ROUND_HALF_UP)
    except InvalidOperation:
        raise InvalidBalanceError  # noqa: B904
    if abs(amount) > MAX_OPENING_BALANCE:
        raise InvalidBalanceError
    return amount


def _money(value: Decimal | None) -> Decimal:
    if value is None:
        return ZERO
    return value.quantize(MONEY_QUANTUM, rounding=ROUND_HALF_UP)


def _account_flow():
    # Income adds to the source account; expenses and transfers leave it.
    return case(
        (Movement.type == MovementType.INCOME, Movement.amount),
        else_=-Movement.amount,
    )


async def _balances(db: AsyncSession, user_id: UUID) -> dict[UUID, Decimal]:
    conditions = (Movement.user_id == user_id, Movement.deleted_at.is_(None))
    outflows = await db.execute(
        select(Movement.account_id, func.sum(_account_flow()))
        .where(*conditions)
        .group_by(Movement.account_id)
    )
    incoming = await db.execute(
        select(Movement.transfer_account_id, func.sum(Movement.amount))
        .where(*conditions, Movement.type == MovementType.TRANSFER)
        .group_by(Movement.transfer_account_id)
    )
    balances: dict[UUID, Decimal] = {}
    for account_id, total in outflows:
        balances[account_id] = _money(total)
    for account_id, total in incoming:
        balances[account_id] = balances.get(account_id, ZERO) + _money(total)
    return balances


def _to_response(account: Account, balances: dict[UUID, Decimal]) -> AccountResponse:
    balance = _money(account.opening_balance) + balances.get(account.id, ZERO)
    return AccountResponse(
        id=account.id,
        name=account.name,
        is_default=account.is_default,
        opening_balance=_money(account.opening_balance),
        balance=_money(balance),
    )


async def list_accounts(db: AsyncSession, user_id: UUID) -> list[AccountResponse]:
    result = await db.scalars(
        select(Account)
        .where(Account.user_id == user_id)
        .order_by(Account.is_default.desc(), Account.name)
    )
    accounts = list(result.all())
    balances = await _balances(db, user_id)
    return [_to_response(account, balances) for account in accounts]


async def create_account(
    db: AsyncSession, user_id: UUID, data: AccountCreate
) -> AccountResponse:
    opening_balance = _normalize_opening_balance(data.opening_balance)
    account = Account(
        user_id=user_id, name=data.name, opening_balance=opening_balance
    )
    db.add(account)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise AccountAlreadyExistsError from None
    await db.refresh(account)
    return _to_response(account, {})


async def update_account(
    db: AsyncSession, user_id: UUID, account_id: UUID, data: AccountUpdate
) -> AccountResponse | None:
    account = await db.scalar(
        select(Account).where(Account.id == account_id, Account.user_id == user_id)
    )
    if account is None:
        return None

    changes = data.model_dump(exclude_unset=True)
    # Validate before mutating so a failed PATCH leaves the row untouched.
    normalized_opening = (
        _normalize_opening_balance(changes["opening_balance"])
        if "opening_balance" in changes
        else None
    )
    if "name" in changes:
        account.name = changes["name"]
    if normalized_opening is not None:
        account.opening_balance = normalized_opening
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise AccountAlreadyExistsError from None
    await db.refresh(account)
    balances = await _balances(db, user_id)
    return _to_response(account, balances)


async def delete_account(db: AsyncSession, user_id: UUID, account_id: UUID) -> bool:
    account = await db.scalar(
        select(Account).where(Account.id == account_id, Account.user_id == user_id)
    )
    if account is None:
        return False
    if account.is_default:
        raise DefaultAccountDeletionError

    # References include soft-deleted movements: they are audit history.
    referenced = await db.scalar(
        select(Movement.id)
        .where(
            Movement.user_id == user_id,
            or_(
                Movement.account_id == account_id,
                Movement.transfer_account_id == account_id,
            ),
        )
        .limit(1)
    )
    active_template = await db.scalar(
        select(RecurringMovement.id)
        .where(
            RecurringMovement.account_id == account_id,
            RecurringMovement.deleted_at.is_(None),
        )
        .limit(1)
    )
    if referenced is not None or active_template is not None:
        raise AccountHasMovementsError

    await db.delete(account)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise AccountHasMovementsError from None
    return True


async def get_balance_history(
    db: AsyncSession,
    user_id: UUID,
    account_id: UUID,
    date_from: date | None = None,
    date_to: date | None = None,
) -> AccountBalanceHistory | None:
    account = await db.scalar(
        select(Account).where(Account.id == account_id, Account.user_id == user_id)
    )
    if account is None:
        return None

    month = func.to_char(Movement.occurred_at, "YYYY-MM")
    conditions = [Movement.user_id == user_id, Movement.deleted_at.is_(None)]
    if date_to is not None:
        conditions.append(Movement.occurred_at <= date_to)

    outflows = await db.execute(
        select(month, func.sum(_account_flow()))
        .where(*conditions, Movement.account_id == account_id)
        .group_by(month)
    )
    incoming = await db.execute(
        select(month, func.sum(Movement.amount))
        .where(
            *conditions,
            Movement.type == MovementType.TRANSFER,
            Movement.transfer_account_id == account_id,
        )
        .group_by(month)
    )

    deltas: dict[str, Decimal] = {}
    for period, total in outflows:
        deltas[period] = deltas.get(period, ZERO) + _money(total)
    for period, total in incoming:
        deltas[period] = deltas.get(period, ZERO) + _money(total)

    first_period = date_from.strftime("%Y-%m") if date_from is not None else None
    running = _money(account.opening_balance)
    points: list[BalanceHistoryPoint] = []
    for period in sorted(deltas):
        running += deltas[period]
        if first_period is not None and period < first_period:
            continue
        points.append(BalanceHistoryPoint(period=period, balance=_money(running)))

    return AccountBalanceHistory(
        account_id=account.id,
        currency=SUPPORTED_CURRENCY,
        opening_balance=_money(account.opening_balance),
        balance=_money(running),
        date_from=date_from,
        date_to=date_to,
        by_period=points,
    )
