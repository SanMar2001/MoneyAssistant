from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import (
    BaseModel,
    Field,
    field_serializer,
    field_validator,
    model_validator,
)

from backend.models.movement import MovementType
from backend.schemas.common import MoneyStr

MAX_DESCRIPTION_LENGTH = 255

# PATCH fields that must not be null when present (null is not an edit).
_NON_NULLABLE_UPDATE_FIELDS = frozenset(
    {
        "type",
        "category_id",
        "account_id",
        "transfer_account_id",
        "amount",
        "currency",
        "occurred_at",
    }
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
    category_id: UUID | None = None
    account_id: UUID
    transfer_account_id: UUID | None = None
    amount: Decimal
    currency: str = "COP"
    occurred_at: date = Field(default_factory=date.today)
    description: str | None = None

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        return _normalize_description(value)

    @model_validator(mode="after")
    def validate_type_shape(self) -> "MovementCreate":
        if self.type is MovementType.TRANSFER:
            if self.transfer_account_id is None:
                raise ValueError("Transfer requires transfer_account_id")
            if self.category_id is not None:
                raise ValueError("Transfer must not include category_id")
        else:
            if self.category_id is None:
                raise ValueError("category_id is required for income/expense")
            if self.transfer_account_id is not None:
                raise ValueError(
                    "transfer_account_id is only allowed for transfers"
                )
        return self


class MovementUpdate(BaseModel):
    type: MovementType | None = None
    category_id: UUID | None = None
    account_id: UUID | None = None
    transfer_account_id: UUID | None = None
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
    category_id: UUID | None
    account_id: UUID
    transfer_account_id: UUID | None
    description: str | None
    amount: Decimal
    currency: str
    occurred_at: date
    created_at: datetime
    recurring_movement_id: UUID | None = None
    scheduled_occurrence_date: date | None = None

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
