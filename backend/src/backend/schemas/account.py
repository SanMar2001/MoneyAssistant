from uuid import UUID

from pydantic import BaseModel, field_validator


class AccountCreate(BaseModel):
    name: str

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        value = value.strip()
        if not value or len(value) > 100:
            raise ValueError("Account name must be between 1 and 100 characters")
        return value


class AccountResponse(BaseModel):
    id: UUID
    name: str
    is_default: bool

    model_config = {"from_attributes": True}
