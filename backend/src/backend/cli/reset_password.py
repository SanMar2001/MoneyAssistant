import argparse
import asyncio
import getpass

from pydantic import validate_email

from backend.core.database import AsyncSessionLocal
from backend.models.user import User
from backend.schemas.user import validate_password
from backend.services import user_service


async def reset_password(email: str, password: str) -> User:
    try:
        # Same normalization as the stored email (EmailStr).
        _, email = validate_email(email)
        validate_password(password)
    except ValueError as exc:
        raise SystemExit(f"Invalid data: {exc}") from None

    async with AsyncSessionLocal() as db:
        user = await user_service.reset_password(db, email, password)

    if user is None:
        raise SystemExit("No account exists with this email.")
    return user


def main() -> None:
    parser = argparse.ArgumentParser(
        description=(
            "Reset the password of any account, reactivate it and close its "
            "open sessions. The new password is always prompted."
        ),
    )
    parser.add_argument("--email", required=True, help="Account email address")
    args = parser.parse_args()

    password = getpass.getpass("New password: ")
    if password != getpass.getpass("Confirm password: "):
        raise SystemExit("Passwords do not match.")

    user = asyncio.run(reset_password(args.email, password))
    print(f"Password reset and account active: {user.email} ({user.id})")


if __name__ == "__main__":
    main()
