from uuid import UUID

from pydantic import BaseModel, EmailStr, field_validator

MIN_PASSWORD_LENGTH = 8


class UserCreate(BaseModel):
    email: EmailStr
    password: str
    full_name: str | None

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        """Require minimum length and at least one non-whitespace character."""
        if len(value) < MIN_PASSWORD_LENGTH or not value.strip():
            raise ValueError(
                f"Password must be at least {MIN_PASSWORD_LENGTH} characters "
                "and must not be whitespace-only"
            )
        return value


class UserResponse(BaseModel):
    id: UUID
    email: EmailStr
    role: str
    full_name: str | None
    active: bool

    model_config = {
        "from_attributes": True,
    }
