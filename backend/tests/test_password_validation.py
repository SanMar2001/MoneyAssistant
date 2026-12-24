import pytest
from pydantic import ValidationError

from backend.schemas.user import UserCreate


@pytest.mark.parametrize("password", ["short", "        ", "", "x" * 129])
def test_weak_password_rejected(password):
    with pytest.raises(ValidationError):
        UserCreate(
            email="user@example.com",
            password=password,
            full_name=None,
        )


@pytest.mark.parametrize("password", ["8-chars!", "x" * 128])
def test_valid_password_accepted(password):
    user = UserCreate(
        email="user@example.com",
        password=password,
        full_name=None,
    )

    assert user.password == password
