from datetime import date
from decimal import Decimal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    field_validator,
    model_validator,
)

from backend.models.movement import MovementType
from backend.schemas.common import MoneyStr
from backend.schemas.movement import MAX_DESCRIPTION_LENGTH, MovementResponse


def _normalize_description(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    if not value:
        return None
    if len(value) > MAX_DESCRIPTION_LENGTH:
        raise ValueError(
            f"Description must be at most {MAX_DESCRIPTION_LENGTH} characters"
        )
    return value


class RecurringMovementCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: MovementType
    category_id: UUID
    account_id: UUID
    amount: Decimal
    description: str | None = None
    start_date: date
    end_date: date | None = None

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        return _normalize_description(value)

    @model_validator(mode="after")
    def validate_schedule(self) -> "RecurringMovementCreate":
        if self.type is MovementType.TRANSFER:
            raise ValueError("Recurring movements only support income or expense")
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("end_date must be on or after start_date")
        return self


class RecurringMovementUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category_id: UUID | None = None
    account_id: UUID | None = None
    amount: Decimal | None = None
    description: str | None = None
    end_date: date | None = None

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        return _normalize_description(value)

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> "RecurringMovementUpdate":
        for field in ("category_id", "account_id", "amount"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} must not be null")
        return self


class RecurringMovementResponse(BaseModel):
    id: UUID
    type: MovementType
    category_id: UUID
    account_id: UUID
    amount: MoneyStr
    description: str | None
    start_date: date
    end_date: date | None

    model_config = ConfigDict(from_attributes=True)


class RecurringDueResponse(BaseModel):
    due_count: int


class RecurringGenerationResponse(BaseModel):
    generated_count: int
    movements: list[MovementResponse]
