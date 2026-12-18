from datetime import date
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, field_validator, model_validator

from backend.schemas.common import MoneyStr


def _validate_period(value: str) -> str:
    value = value.strip()
    if len(value) != 7:
        raise ValueError("period must use YYYY-MM format")
    try:
        year = int(value[:4])
        month = int(value[5:7])
        if value[4] != "-":
            raise ValueError
        date(year, month, 1)
    except (TypeError, ValueError):
        raise ValueError("period must be a valid YYYY-MM month") from None
    return value


class BudgetCreate(BaseModel):
    category_id: UUID
    period: str
    amount: Decimal

    @field_validator("period")
    @classmethod
    def validate_period(cls, value: str) -> str:
        return _validate_period(value)


class BudgetUpdate(BaseModel):
    category_id: UUID | None = None
    period: str | None = None
    amount: Decimal | None = None

    @field_validator("period")
    @classmethod
    def validate_period(cls, value: str | None) -> str | None:
        return None if value is None else _validate_period(value)

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> "BudgetUpdate":
        for field in ("category_id", "period", "amount"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} must not be null")
        return self


class BudgetResponse(BaseModel):
    id: UUID
    category_id: UUID
    period: str
    amount: MoneyStr
    spent: MoneyStr
    remaining: MoneyStr
    currency: str
