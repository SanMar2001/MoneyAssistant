import os

import pytest

os.environ["DATABASE_URL"] = (
    "postgresql+asyncpg://test:test@localhost:5432/moneyassistant_test"
)
os.environ["JWT_SECRET_KEY"] = (
    "test-only-secret-not-for-production-use-64-bytes-or-more-for-sha512"
)
os.environ["JWT_ALGORITHM"] = "HS256"
os.environ["JWT_ACCESS_TOKEN_EXPIRE_MINUTES"] = "30"
os.environ["DB_ECHO"] = "false"


@pytest.fixture(autouse=True)
def _reset_dependency_overrides():
    yield

    from backend.main import app

    app.dependency_overrides.clear()
