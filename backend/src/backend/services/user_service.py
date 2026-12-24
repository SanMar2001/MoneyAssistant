from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.core.roles import UserRole
from backend.core.security import hash_password, verify_password
from backend.exceptions.user import (
    EmailAlreadyExistsError,
    InvalidCurrentPasswordError,
    LastActiveAdminError,
)
from backend.models.account import Account
from backend.models.user import User
from backend.schemas.user import UserCreate

MAX_LOGIN_ATTEMPTS = 3
LOCKOUT = timedelta(minutes=5)


async def create_user(
    db: AsyncSession,
    user_data: UserCreate,
    *,
    role: UserRole = UserRole.USER,
) -> User:
    result = await db.execute(select(User).where(User.email == user_data.email))

    existing_user = result.scalar_one_or_none()

    if existing_user:
        raise EmailAlreadyExistsError

    user = User(
        email=user_data.email,
        password_hash=hash_password(user_data.password),
        full_name=user_data.full_name,
        role=role.value,
    )

    db.add(user)
    await db.flush()
    db.add(Account(user_id=user.id, name="Efectivo", is_default=True))
    await db.commit()
    await db.refresh(user)

    return user


async def get_users(db: AsyncSession) -> list[User]:
    result = await db.execute(select(User))
    users = result.scalars().all()
    return users


async def delete_user(db: AsyncSession, user_id: UUID) -> User | None:
    # Lock every active admin (in a fixed order) so that two simultaneous
    # requests cannot each see the other admin as still active.
    active_admins = await db.execute(
        select(User.id)
        .where(User.role == UserRole.ADMIN.value, User.active)
        .order_by(User.id)
        .with_for_update()
    )
    if active_admins.scalars().all() == [user_id]:
        raise LastActiveAdminError

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()

    if user is None:
        return None

    user.active = False
    await db.commit()
    await db.refresh(user)
    return user


async def change_password(
    db: AsyncSession, user: User, current_password: str, new_password: str
) -> None:
    # Locked and re-read: a simultaneous change must not be overwritten.
    await db.refresh(user, with_for_update=True)
    if not verify_password(current_password, user.password_hash):
        raise InvalidCurrentPasswordError

    user.password_hash = hash_password(new_password)
    user.token_version += 1
    await db.commit()


async def reset_password(
    db: AsyncSession, email: str, new_password: str
) -> User | None:
    result = await db.execute(
        select(User).where(User.email == email).with_for_update()
    )
    user = result.scalar_one_or_none()

    if user is None:
        return None

    user.password_hash = hash_password(new_password)
    user.token_version += 1
    user.active = True
    user.failed_login_attempts = 0
    user.locked_until = None
    await db.commit()
    return user


async def authenticate_user(
    db: AsyncSession,
    email: str,
    password: str,
) -> User | None:
    # Locked and re-read: simultaneous attempts cannot skip the count.
    result = await db.execute(
        select(User)
        .where(User.email == email)
        .with_for_update()
        .execution_options(populate_existing=True)
    )

    user = result.scalar_one_or_none()
    now = datetime.now(UTC)
    valid = False

    if (
        user is not None
        and user.active
        and (user.locked_until is None or user.locked_until <= now)
    ):
        valid = verify_password(password, user.password_hash)
        user.locked_until = None
        if valid:
            user.failed_login_attempts = 0
        else:
            user.failed_login_attempts += 1
            if user.failed_login_attempts >= MAX_LOGIN_ATTEMPTS:
                user.failed_login_attempts = 0
                user.locked_until = now + LOCKOUT

    # Always ends the transaction, which releases the row lock.
    await db.commit()

    return user if valid else None
