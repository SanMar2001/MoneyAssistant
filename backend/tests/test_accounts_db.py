from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

import pytest
from sqlalchemy.exc import IntegrityError

from backend.models.movement import Movement, MovementType


async def test_user_gets_owner_scoped_default_cash_account(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")

    alice_accounts = await client.get("/accounts/", headers=alice)
    bob_accounts = await client.get("/accounts/", headers=bob)

    assert alice_accounts.status_code == 200
    assert len(alice_accounts.json()["body"]) == 1
    assert alice_accounts.json()["body"][0]["name"] == "Efectivo"
    assert alice_accounts.json()["body"][0]["is_default"] is True
    assert (
        alice_accounts.json()["body"][0]["id"] != bob_accounts.json()["body"][0]["id"]
    )


async def test_user_can_create_account_and_duplicate_name_is_conflict(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    headers = await auth_headers("alice@example.com")

    created = await client.post("/accounts/", json={"name": " Banco "}, headers=headers)
    duplicate = await client.post("/accounts/", json={"name": "Banco"}, headers=headers)

    assert created.status_code == 201
    assert created.json()["body"]["name"] == "Banco"
    assert duplicate.status_code == 409


async def test_movement_requires_account_owned_by_actor(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    category_response = await client.post(
        "/categories/", json={"name": "Food"}, headers=alice
    )
    category = category_response.json()["body"]
    bob_account = (await client.get("/accounts/", headers=bob)).json()["body"][0]

    response = await client.post(
        "/movements/",
        json={
            "type": "expense",
            "category_id": category["id"],
            "account_id": bob_account["id"],
            "amount": "1.00",
        },
        headers=alice,
    )
    assert response.status_code == 422


async def test_movement_response_and_patch_include_account(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    headers = await auth_headers("alice@example.com")
    category = (
        await client.post("/categories/", json={"name": "Food"}, headers=headers)
    ).json()["body"]
    account = (await client.get("/accounts/", headers=headers)).json()["body"][0]
    created = await client.post(
        "/movements/",
        json={
            "type": "expense",
            "category_id": category["id"],
            "account_id": account["id"],
            "amount": "1.00",
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    assert created.json()["body"]["account_id"] == account["id"]

    second = (
        await client.post("/accounts/", json={"name": "Banco"}, headers=headers)
    ).json()["body"]
    patched = await client.patch(
        f"/movements/{created.json()['body']['id']}",
        json={"account_id": second["id"]},
        headers=headers,
    )
    assert patched.status_code == 200
    assert UUID(patched.json()["body"]["account_id"]) == UUID(second["id"])


async def test_database_rejects_cross_owner_account_reference(
    client, create_user_fixture, auth_headers, db_session
):
    alice_user = await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    category = (await client.post("/categories/", json={"name": "Food"}, headers=alice)).json()["body"]
    bob_account = (await client.get("/accounts/", headers=bob)).json()["body"][0]

    db_session.add(
        Movement(
            user_id=alice_user.id,
            category_id=UUID(category["id"]),
            account_id=UUID(bob_account["id"]),
            type=MovementType.EXPENSE,
            amount=Decimal("1.00"),
            currency="COP",
            occurred_at=datetime.now(UTC).date(),
        )
    )
    with pytest.raises(IntegrityError):
        await db_session.commit()
    await db_session.rollback()
