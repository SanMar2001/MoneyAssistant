from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient

from backend.api.dependencies import get_current_user
from backend.core.database import get_db
from backend.core.roles import UserRole
from backend.main import app


class _Scalars:
    def __init__(self, items):
        self._items = items

    def all(self):
        return self._items


class _Result:
    def __init__(self, user=None, items=None):
        self._user = user
        self._items = items or []

    def scalar_one_or_none(self):
        return self._user

    def scalars(self):
        return _Scalars(self._items)


class FakeSession:
    def __init__(self, user=None, items=None):
        self.user = user
        self.items = items or []
        self.deleted = False
        self.committed = False

    async def execute(self, *args, **kwargs):
        return _Result(self.user, self.items)

    async def delete(self, *args, **kwargs):
        self.deleted = True

    async def commit(self):
        self.committed = True

    async def refresh(self, *args, **kwargs):
        return None


def _override_db(session):
    async def _get_db():
        yield session

    return _get_db


def _override_user(role):
    user = SimpleNamespace(role=role, active=True)
    app.dependency_overrides[get_current_user] = lambda: user
    return user


def _client():
    return TestClient(app)


def test_list_users_requires_authentication():
    app.dependency_overrides[get_db] = _override_db(FakeSession())

    response = _client().get("/users/")

    assert response.status_code == 401


def test_list_users_requires_admin():
    _override_user(UserRole.USER)
    app.dependency_overrides[get_db] = _override_db(FakeSession())

    response = _client().get("/users/")

    assert response.status_code == 403


def test_list_users_as_admin():
    _override_user(UserRole.ADMIN)
    app.dependency_overrides[get_db] = _override_db(FakeSession(items=[]))

    response = _client().get("/users/")

    assert response.status_code == 200
    assert response.json() == {"status": 200, "body": []}


def test_delete_user_requires_authentication():
    app.dependency_overrides[get_db] = _override_db(FakeSession())

    response = _client().delete(f"/users/{uuid4()}")

    assert response.status_code == 401


def test_delete_user_requires_admin():
    _override_user(UserRole.USER)
    app.dependency_overrides[get_db] = _override_db(FakeSession())

    response = _client().delete(f"/users/{uuid4()}")

    assert response.status_code == 403


def test_delete_user_with_malformed_id_returns_422():
    _override_user(UserRole.ADMIN)
    app.dependency_overrides[get_db] = _override_db(FakeSession())

    response = _client().delete("/users/not-a-uuid")

    assert response.status_code == 422


def test_delete_user_deactivates_instead_of_deleting():
    existing = SimpleNamespace(
        id=uuid4(),
        email="user@example.com",
        role="user",
        full_name=None,
        active=True,
        password_hash="hashed-secret-value",
    )
    session = FakeSession(user=existing)
    _override_user(UserRole.ADMIN)
    app.dependency_overrides[get_db] = _override_db(session)

    response = _client().delete(f"/users/{existing.id}")

    assert response.status_code == 200
    body = response.json()["body"]
    assert body["active"] is False
    assert "password_hash" not in body
    assert existing.active is False
    assert session.deleted is False
    assert session.committed is True


def test_create_user_duplicate_email_returns_409():
    existing = SimpleNamespace(email="user@example.com")
    session = FakeSession(user=existing)
    _override_user(UserRole.ADMIN)
    app.dependency_overrides[get_db] = _override_db(session)

    response = _client().post(
        "/users/",
        json={
            "email": "user@example.com",
            "password": "long-enough",
            "full_name": None,
        },
    )

    assert response.status_code == 409
    assert response.json()["status"] == 409
