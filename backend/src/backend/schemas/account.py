from datetime import date
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, field_validator, model_validator

from backend.schemas.common import MoneyStr

MAX_ACCOUNT_NAME_LENGTH = 100


def _normalize_name(value: str) -> str:
    value = value.strip()
    if not value or len(value) > MAX_ACCOUNT_NAME_LENGTH:
        raise ValueError("Account name must be between 1 and 100 characters")
    return value


class AccountCreate(BaseModel):
    name: str
    opening_balance: Decimal = Decimal("0.00")

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        return _normalize_name(value)


class AccountUpdate(BaseModel):
    name: str | None = None
    opening_balance: Decimal | None = None

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str | None) -> str | None:
        return None if value is None else _normalize_name(value)

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> "AccountUpdate":
        for field in ("name", "opening_balance"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} must not be null")
        return self


class AccountResponse(BaseModel):
    id: UUID
    name: str
    is_default: bool
    opening_balance: MoneyStr
    balance: MoneyStr


class BalanceHistoryPoint(BaseModel):
    period: str
    balance: MoneyStr


class AccountBalanceHistory(BaseModel):
    account_id: UUID
    currency: str
    opening_balance: MoneyStr
    balance: MoneyStr
    date_from: date | None
    date_to: date | None
    by_period: list[BalanceHistoryPoint]
