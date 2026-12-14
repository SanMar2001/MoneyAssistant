from datetime import date, datetime
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from pydantic import (
    BaseModel,
    Field,
    PlainSerializer,
    field_serializer,
    field_validator,
    model_validator,
)

from backend.models.movement import MovementType

MAX_DESCRIPTION_LENGTH = 255

# JSON string keeps money lossless; never expose a binary float.
MoneyStr = Annotated[
    Decimal,
    PlainSerializer(lambda value: format(value, "f"), return_type=str),
]

# PATCH fields that must not be null when present (null is not an edit).
_NON_NULLABLE_UPDATE_FIELDS = frozenset(
    {"type", "category_id", "account_id", "amount", "currency", "occurred_at"}
)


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


class MovementCreate(BaseModel):
    type: MovementType
    category_id: UUID
    account_id: UUID
    amount: Decimal
    currency: str = "COP"
    occurred_at: date = Field(default_factory=date.today)
    description: str | None = None

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        return _normalize_description(value)


class MovementUpdate(BaseModel):
    type: MovementType | None = None
    category_id: UUID | None = None
    account_id: UUID | None = None
    amount: Decimal | None = None
    currency: str | None = None
    occurred_at: date | None = None
    description: str | None = None

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        return _normalize_description(value)

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> "MovementUpdate":
        nulls = _NON_NULLABLE_UPDATE_FIELDS & self.model_fields_set
        for field in nulls:
            if getattr(self, field) is None:
                raise ValueError(f"{field} must not be null")
        return self


class MovementResponse(BaseModel):
    id: UUID
    type: MovementType
    category_id: UUID
    account_id: UUID
    description: str | None
    amount: Decimal
    currency: str
    occurred_at: date
    created_at: datetime

    model_config = {
        "from_attributes": True,
    }

    @field_serializer("amount")
    def serialize_amount(self, amount: Decimal) -> str:
        # JSON string keeps money lossless; never expose a binary float.
        return format(amount, "f")


class CategorySummary(BaseModel):
    category_id: UUID
    category_name: str
    type: MovementType
    total: MoneyStr


class PeriodSummary(BaseModel):
    period: str
    income: MoneyStr
    expense: MoneyStr
    balance: MoneyStr


class MovementSummary(BaseModel):
    currency: str
    date_from: date | None
    date_to: date | None
    total_income: MoneyStr
    total_expense: MoneyStr
    balance: MoneyStr
    by_category: list[CategorySummary]
    by_period: list[PeriodSummary]
