from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from backend.exceptions.account import AccountAlreadyExistsError
from backend.models.account import Account
from backend.schemas.account import AccountCreate


async def list_accounts(db: AsyncSession, user_id: UUID) -> list[Account]:
    result = await db.scalars(
        select(Account)
        .where(Account.user_id == user_id)
        .order_by(Account.is_default.desc(), Account.name)
    )
    return list(result.all())


async def create_account(
    db: AsyncSession, user_id: UUID, data: AccountCreate
) -> Account:
    account = Account(user_id=user_id, name=data.name)
    db.add(account)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise AccountAlreadyExistsError from None
    await db.refresh(account)
    return account
