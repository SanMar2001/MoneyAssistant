from uuid import uuid4

from backend.models.user import User


async def test_user_cannot_list_users(client, create_user_fixture, auth_headers):
    await create_user_fixture(email="user@example.com")

    headers = await auth_headers("user@example.com", "ValidPass123")
    response = await client.get("/users/", headers=headers)

    assert response.status_code == 403


async def test_admin_can_list_users(
    client, create_admin_fixture, auth_headers
):
    await create_admin_fixture(email="admin@example.com")

    headers = await auth_headers("admin@example.com", "ValidPass123")
    response = await client.get("/users/", headers=headers)

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == 200
    assert len(body["body"]) == 1
    assert all("password_hash" not in item for item in body["body"])


async def test_user_cannot_delete_user(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="user@example.com")
    target = await create_user_fixture(email="target@example.com")

    headers = await auth_headers("user@example.com", "ValidPass123")
    response = await client.delete(f"/users/{target.id}", headers=headers)

    assert response.status_code == 403


async def test_admin_delete_deactivates_row_without_removing_it(
    client,
    create_admin_fixture,
    create_user_fixture,
    auth_headers,
    db_session,
):
    admin = await create_admin_fixture(email="admin@example.com")
    target = await create_user_fixture(email="target@example.com")

    headers = await auth_headers(admin.email, "ValidPass123")
    response = await client.delete(f"/users/{target.id}", headers=headers)

    assert response.status_code == 200
    body = response.json()["body"]
    assert body["id"] == str(target.id)
    assert body["active"] is False
    assert "password_hash" not in response.text

    row = await db_session.get(User, target.id)
    assert row is not None
    assert row.email == "target@example.com"
    assert row.active is False


async def test_admin_delete_unknown_user_returns_404(
    client, create_admin_fixture, auth_headers
):
    admin = await create_admin_fixture(email="admin@example.com")
    headers = await auth_headers(admin.email, "ValidPass123")

    response = await client.delete(f"/users/{uuid4()}", headers=headers)

    assert response.status_code == 404
