from typing import Annotated
from uuid import UUID

from pydantic import AfterValidator, BaseModel, EmailStr

MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128


def validate_password(value: str) -> str:
    """Rules for new passwords only; login must keep accepting older ones."""
    if (
        not MIN_PASSWORD_LENGTH <= len(value) <= MAX_PASSWORD_LENGTH
        or not value.strip()
    ):
        raise ValueError(
            f"Password must be {MIN_PASSWORD_LENGTH} to {MAX_PASSWORD_LENGTH} "
            "characters and must not be whitespace-only"
        )
    return value


NewPassword = Annotated[str, AfterValidator(validate_password)]


class UserCreate(BaseModel):
    email: EmailStr
    password: NewPassword
    full_name: str | None


class PasswordChange(BaseModel):
    current_password: str
    new_password: NewPassword


class UserResponse(BaseModel):
    id: UUID
    email: EmailStr
    role: str
    full_name: str | None
    active: bool

    model_config = {
        "from_attributes": True,
    }
