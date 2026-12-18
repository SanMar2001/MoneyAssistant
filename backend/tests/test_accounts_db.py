from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from backend.models.account import Account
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


async def test_account_opening_balance_and_transfer_movement_roundtrip(
    create_user_fixture, db_session
):
    user = await create_user_fixture(email="alice@example.com")
    user_id = user.id
    cash = await db_session.scalar(
        select(Account).where(Account.user_id == user_id, Account.is_default.is_(True))
    )
    cash_id = cash.id
    assert cash.opening_balance == Decimal("0.00")

    bank = Account(user_id=user_id, name="Banco", opening_balance=Decimal("-25.50"))
    db_session.add(bank)
    await db_session.flush()
    bank_id = bank.id

    transfer = Movement(
        user_id=user_id,
        type=MovementType.TRANSFER,
        category_id=None,
        account_id=bank_id,
        transfer_account_id=cash_id,
        amount=Decimal("100.00"),
        currency="COP",
        occurred_at=datetime.now(UTC).date(),
    )
    db_session.add(transfer)
    await db_session.commit()
    transfer_id = transfer.id

    db_session.expire_all()
    loaded = await db_session.get(Movement, transfer_id)
    assert loaded.type is MovementType.TRANSFER
    assert loaded.category_id is None
    assert loaded.transfer_account_id == cash_id
    assert (await db_session.get(Account, bank_id)).opening_balance == Decimal("-25.50")


async def test_database_rejects_malformed_transfers(
    create_user_fixture, db_session
):
    user = await create_user_fixture(email="alice@example.com")
    user_id = user.id
    bank = Account(user_id=user_id, name="Banco")
    db_session.add(bank)
    await db_session.commit()
    bank_id = bank.id

    for destination in (None, bank_id):
        db_session.add(
            Movement(
                user_id=user_id,
                type=MovementType.TRANSFER,
                category_id=None,
                account_id=bank_id,
                transfer_account_id=destination,
                amount=Decimal("1.00"),
                currency="COP",
                occurred_at=datetime.now(UTC).date(),
            )
        )
        with pytest.raises(IntegrityError):
            await db_session.commit()
        await db_session.rollback()


async def _account(client, headers, name, opening_balance=None):
    payload = {"name": name}
    if opening_balance is not None:
        payload["opening_balance"] = opening_balance
    response = await client.post("/accounts/", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _category(client, headers, name="Food"):
    response = await client.post("/categories/", json={"name": name}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _account_movement(
    client, headers, category_id, account_id, *, movement_type="expense",
    amount="10.00", occurred_at=None, **overrides,
):
    payload = {
        "type": movement_type,
        "category_id": category_id,
        "account_id": account_id,
        "amount": amount,
        **overrides,
    }
    if occurred_at is not None:
        payload["occurred_at"] = occurred_at
    response = await client.post("/movements/", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _transfer(
    client, headers, source_id, destination_id, *, amount="1.00",
    occurred_at=None,
):
    payload = {
        "type": "transfer",
        "account_id": source_id,
        "transfer_account_id": destination_id,
        "amount": amount,
    }
    if occurred_at is not None:
        payload["occurred_at"] = occurred_at
    response = await client.post("/movements/", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _balances(client, headers):
    response = await client.get("/accounts/", headers=headers)
    assert response.status_code == 200, response.text
    return {item["name"]: item for item in response.json()["body"]}


async def test_account_list_and_create_expose_exact_balances(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    headers = await auth_headers("alice@example.com")

    initial = await _balances(client, headers)
    assert initial["Efectivo"]["opening_balance"] == "0.00"
    assert initial["Efectivo"]["balance"] == "0.00"

    created = await _account(client, headers, "Banco", "150000.5")
    assert created["opening_balance"] == "150000.50"
    assert created["balance"] == "150000.50"
    negative = await _account(client, headers, "Tarjeta", "-25.555")
    assert negative["opening_balance"] == "-25.56"
    assert negative["balance"] == "-25.56"
    defaulted = await _account(client, headers, "Ahorros")
    assert defaulted["opening_balance"] == "0.00"

    for bad in ("1000000000000.00", "NaN", "Infinity", "abc"):
        response = await client.post(
            "/accounts/",
            json={"name": "Mala", "opening_balance": bad},
            headers=headers,
        )
        assert response.status_code == 422, bad


async def test_account_balance_is_derived_from_movements(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    category = await _category(client, alice)
    bank = await _account(client, alice, "Banco", "1000.00")
    cash = (await _balances(client, alice))["Efectivo"]
    patched = await client.patch(
        f"/accounts/{cash['id']}",
        json={"opening_balance": "200.00"},
        headers=alice,
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["body"]["balance"] == "200.00"

    await _account_movement(
        client, alice, category["id"], bank["id"],
        movement_type="income", amount="500.25",
    )
    await _account_movement(
        client, alice, category["id"], bank["id"], amount="100.10"
    )
    await _transfer(client, alice, bank["id"], cash["id"], amount="300.00")
    removed = await _account_movement(
        client, alice, category["id"], bank["id"],
        movement_type="income", amount="999.00",
    )
    assert (
        await client.delete(f"/movements/{removed['id']}", headers=alice)
    ).status_code == 200

    balances = await _balances(client, alice)
    assert balances["Banco"]["balance"] == "1100.15"
    assert balances["Efectivo"]["balance"] == "500.00"
    assert isinstance(balances["Banco"]["balance"], str)

    bob_balances = await _balances(client, bob)
    assert bob_balances["Efectivo"]["balance"] == "0.00"
    assert len(bob_balances) == 1


async def test_account_patch_updates_name_and_opening_balance(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    category = await _category(client, alice)
    bank = await _account(client, alice, "Banco", "20.00")
    await _account(client, alice, "Ahorros")
    await _account_movement(client, alice, category["id"], bank["id"], amount="5.00")

    patched = await client.patch(
        f"/accounts/{bank['id']}",
        json={"name": "Banco Nuevo", "opening_balance": "50.00"},
        headers=alice,
    )
    assert patched.status_code == 200, patched.text
    body = patched.json()["body"]
    assert body["name"] == "Banco Nuevo"
    assert body["opening_balance"] == "50.00"
    assert body["balance"] == "45.00"

    duplicate = await client.patch(
        f"/accounts/{body['id']}",
        json={"name": " Ahorros "},
        headers=alice,
    )
    assert duplicate.status_code == 409
    assert "already exists" in duplicate.json()["body"]["message"]

    for payload in ({"name": None}, {"opening_balance": None}, {"name": " "}):
        invalid = await client.patch(
            f"/accounts/{body['id']}", json=payload, headers=alice
        )
        assert invalid.status_code == 422, payload

    foreign = await client.patch(
        f"/accounts/{body['id']}", json={"name": "Robo"}, headers=bob
    )
    unknown = await client.patch(
        f"/accounts/{uuid4()}", json={"name": "Robo"}, headers=bob
    )
    assert foreign.status_code == unknown.status_code == 404
    assert foreign.json() == unknown.json()
    unchanged = await _balances(client, alice)
    assert unchanged["Banco Nuevo"]["balance"] == "45.00"

    unauthenticated = await client.patch(
        f"/accounts/{body['id']}", json={"name": "X"}
    )
    assert unauthenticated.status_code == 401


async def test_account_delete_rules(client, create_user_fixture, auth_headers):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    category = await _category(client, alice)
    cash = (await _balances(client, alice))["Efectivo"]

    default_delete = await client.delete(f"/accounts/{cash['id']}", headers=alice)
    assert default_delete.status_code == 409
    assert "Default account" in default_delete.json()["body"]["message"]

    empty = await _account(client, alice, "Vacía")
    deleted_empty = await client.delete(f"/accounts/{empty['id']}", headers=alice)
    assert deleted_empty.status_code == 200
    assert deleted_empty.json()["body"] == {"message": "Account deleted"}

    used = await _account(client, alice, "Usada")
    await _account_movement(client, alice, category["id"], used["id"])
    used_delete = await client.delete(f"/accounts/{used['id']}", headers=alice)
    assert used_delete.status_code == 409
    assert "has movements" in used_delete.json()["body"]["message"]

    destination = await _account(client, alice, "Destino")
    transfer = await _transfer(client, alice, used["id"], destination["id"])
    assert (
        await client.delete(f"/accounts/{destination['id']}", headers=alice)
    ).status_code == 409
    assert (
        await client.delete(f"/movements/{transfer['id']}", headers=alice)
    ).status_code == 200
    assert (
        await client.delete(f"/accounts/{destination['id']}", headers=alice)
    ).status_code == 409

    foreign = await client.delete(f"/accounts/{used['id']}", headers=bob)
    unknown = await client.delete(f"/accounts/{uuid4()}", headers=bob)
    assert foreign.status_code == unknown.status_code == 404
    assert foreign.json() == unknown.json()
    assert "Usada" in await _balances(client, alice)


async def test_account_balance_history_is_monthly_and_derived(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    category = await _category(client, alice)
    bank = await _account(client, alice, "Banco", "1000.00")
    cash = (await _balances(client, alice))["Efectivo"]

    await _account_movement(
        client, alice, category["id"], bank["id"],
        movement_type="income", amount="500.00", occurred_at="2026-01-10",
    )
    await _transfer(
        client, alice, bank["id"], cash["id"], amount="200.00",
        occurred_at="2026-01-20",
    )
    removable = await _account_movement(
        client, alice, category["id"], bank["id"], amount="100.25",
        occurred_at="2026-02-05",
    )
    await _transfer(
        client, alice, cash["id"], bank["id"], amount="50.00",
        occurred_at="2026-02-15",
    )

    async def history(**params):
        response = await client.get(
            f"/accounts/{bank['id']}/balance-history",
            headers=alice,
            params=params,
        )
        assert response.status_code == 200, response.text
        return response.json()["body"]

    full = await history()
    assert full["account_id"] == bank["id"]
    assert full["currency"] == "COP"
    assert full["opening_balance"] == "1000.00"
    assert full["balance"] == "1249.75"
    assert [(p["period"], p["balance"]) for p in full["by_period"]] == [
        ("2026-01", "1300.00"),
        ("2026-02", "1249.75"),
    ]

    january = await history(date_to="2026-01-31")
    assert january["balance"] == "1300.00"
    assert [p["period"] for p in january["by_period"]] == ["2026-01"]

    february = await history(date_from="2026-02-01")
    assert february["balance"] == "1249.75"
    assert [(p["period"], p["balance"]) for p in february["by_period"]] == [
        ("2026-02", "1249.75")
    ]

    assert (
        await client.delete(f"/movements/{removable['id']}", headers=alice)
    ).status_code == 200
    after_delete = await history()
    assert after_delete["balance"] == "1350.00"
    assert [(p["period"], p["balance"]) for p in after_delete["by_period"]] == [
        ("2026-01", "1300.00"),
        ("2026-02", "1350.00"),
    ]
    no_movements = await history(date_from="2026-03-01")
    assert no_movements["by_period"] == []
    assert no_movements["balance"] == "1350.00"

    inverted = await client.get(
        f"/accounts/{bank['id']}/balance-history",
        headers=alice,
        params={"date_from": "2026-02-01", "date_to": "2026-01-01"},
    )
    assert inverted.status_code == 422
    foreign = await client.get(
        f"/accounts/{bank['id']}/balance-history", headers=bob
    )
    unknown = await client.get(
        f"/accounts/{uuid4()}/balance-history", headers=bob
    )
    assert foreign.status_code == unknown.status_code == 404
    assert foreign.json() == unknown.json()
    unauthenticated = await client.get(f"/accounts/{bank['id']}/balance-history")
    assert unauthenticated.status_code == 401
