import pytest
from pydantic import ValidationError

from backend.schemas.user import UserCreate


@pytest.mark.parametrize("password", ["short", "        ", ""])
def test_weak_password_rejected(password):
    with pytest.raises(ValidationError):
        UserCreate(
            email="user@example.com",
            password=password,
            full_name=None,
        )


def test_valid_password_accepted():
    user = UserCreate(
        email="user@example.com",
        password="long-enough",
        full_name=None,
    )

    assert user.password == "long-enough"
