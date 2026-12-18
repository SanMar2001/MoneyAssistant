from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from backend.exceptions.movement import InvalidAmountError

MONEY_QUANTUM = Decimal("0.01")
ZERO = Decimal("0.00")
MAX_AMOUNT = Decimal("999999999999.99")  # NUMERIC(14, 2) bound.
SUPPORTED_CURRENCY = "COP"


def normalize_positive_amount(value: Decimal) -> Decimal:
    if not value.is_finite():
        raise InvalidAmountError
    try:
        amount = value.quantize(MONEY_QUANTUM, rounding=ROUND_HALF_UP)
    except InvalidOperation:
        raise InvalidAmountError  # noqa: B904
    if amount <= 0 or amount > MAX_AMOUNT:
        raise InvalidAmountError
    return amount


def money(value: Decimal | None) -> Decimal:
    if value is None:
        return ZERO
    return value.quantize(MONEY_QUANTUM, rounding=ROUND_HALF_UP)
