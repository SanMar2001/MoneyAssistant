from decimal import Decimal
from typing import Annotated, Generic, TypeVar

from pydantic import BaseModel, PlainSerializer

T = TypeVar("T")

# JSON string keeps money lossless; never expose a binary float.
MoneyStr = Annotated[
    Decimal,
    PlainSerializer(lambda value: format(value, "f"), return_type=str),
]


class ApiResponse(BaseModel, Generic[T]):  # noqa: UP046
    status: int
    body: T
