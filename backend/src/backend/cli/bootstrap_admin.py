import argparse
import asyncio
import getpass

from pydantic import ValidationError
from sqlalchemy import select

from backend.core.database import AsyncSessionLocal
from backend.core.roles import UserRole
from backend.exceptions.user import EmailAlreadyExistsError
from backend.models.user import User
from backend.schemas.user import UserCreate
from backend.services.user_service import create_user


async def bootstrap_admin(email: str, password: str) -> User:
    try:
        user_data = UserCreate(email=email, password=password, full_name=None)
    except ValidationError as exc:
        details = "; ".join(
            f"{'.'.join(str(part) for part in error['loc'])}: {error['msg']}"
            for error in exc.errors()
        )
        raise SystemExit(f"Invalid admin account data: {details}") from None

    async with AsyncSessionLocal() as db:
        existing_admin = await db.execute(
            select(User).where(User.role == UserRole.ADMIN.value)
        )

        if existing_admin.scalars().first() is not None:
            raise SystemExit("An admin already exists; refusing to create another.")

        try:
            return await create_user(db, user_data, role=UserRole.ADMIN)
        except EmailAlreadyExistsError:
            raise SystemExit(
                "A user with this email already exists; refusing to create the admin."
            ) from None


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Create the first ADMIN user without exposing it over HTTP.",
    )
    parser.add_argument("--email", required=True, help="Admin email address")
    parser.add_argument(
        "--password",
        help="Admin password (omit to be prompted without echoing)",
    )
    args = parser.parse_args()

    password = args.password
    if password is None:
        password = getpass.getpass("Admin password: ")
        confirmation = getpass.getpass("Confirm password: ")
        if password != confirmation:
            raise SystemExit("Passwords do not match.")

    user = asyncio.run(bootstrap_admin(args.email, password))
    print(f"Created admin user {user.email} ({user.id})")


if __name__ == "__main__":
    main()
