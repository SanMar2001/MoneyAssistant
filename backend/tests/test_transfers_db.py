from uuid import uuid4


async def _create_account(client, headers, name, opening_balance="0.00"):
    response = await client.post(
        "/accounts/",
        json={"name": name, "opening_balance": opening_balance},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _create_category(client, headers, name="Food"):
    response = await client.post("/categories/", json={"name": name}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _create_movement(
    client, headers, category_id, account_id, *, movement_type, amount,
    occurred_at="2026-01-10",
):
    response = await client.post(
        "/movements/",
        json={
            "type": movement_type,
            "category_id": category_id,
            "account_id": account_id,
            "amount": amount,
            "occurred_at": occurred_at,
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _transfer_payload(
    client, headers, source_id, destination_id, amount="30.00",
    occurred_at="2026-01-15",
):
    return await client.post(
        "/movements/",
        json={
            "type": "transfer",
            "account_id": source_id,
            "transfer_account_id": destination_id,
            "amount": amount,
            "occurred_at": occurred_at,
        },
        headers=headers,
    )


async def _balances(client, headers):
    response = await client.get("/accounts/", headers=headers)
    assert response.status_code == 200, response.text
    return {item["name"]: item["balance"] for item in response.json()["body"]}


async def _summary(client, headers):
    response = await client.get("/movements/summary", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["body"]


async def test_transfer_moves_balance_and_is_excluded_from_summary(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice)
    bank = await _create_account(client, alice, "Banco", "100.00")
    cash = next(
        item
        for item in (await client.get("/accounts/", headers=alice)).json()["body"]
        if item["name"] == "Efectivo"
    )
    await _create_movement(
        client, alice, category["id"], bank["id"],
        movement_type="income", amount="20.00",
    )
    await _create_movement(
        client, alice, category["id"], bank["id"],
        movement_type="expense", amount="10.00",
    )
    before = await _summary(client, alice)

    response = await _transfer_payload(client, alice, bank["id"], cash["id"])
    assert response.status_code == 201, response.text
    transfer = response.json()["body"]
    assert transfer["type"] == "transfer"
    assert transfer["category_id"] is None
    assert transfer["account_id"] == bank["id"]
    assert transfer["transfer_account_id"] == cash["id"]
    assert transfer["amount"] == "30.00"

    assert await _balances(client, alice) == {"Efectivo": "30.00", "Banco": "80.00"}
    assert await _summary(client, alice) == before
    assert before["total_income"] == "20.00"
    assert before["total_expense"] == "10.00"
    assert before["balance"] == "10.00"

    listed = (await client.get("/movements/", headers=alice)).json()["body"]
    assert any(
        item["id"] == transfer["id"] and item["type"] == "transfer"
        for item in listed
    )


async def test_soft_deleting_transfer_restores_balances(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    bank = await _create_account(client, alice, "Banco", "100.00")
    cash = next(
        item
        for item in (await client.get("/accounts/", headers=alice)).json()["body"]
        if item["name"] == "Efectivo"
    )
    transfer = (
        await _transfer_payload(client, alice, bank["id"], cash["id"])
    ).json()["body"]
    assert await _balances(client, alice) == {"Efectivo": "30.00", "Banco": "70.00"}

    deleted = await client.delete(f"/movements/{transfer['id']}", headers=alice)
    assert deleted.status_code == 200
    assert await _balances(client, alice) == {"Efectivo": "0.00", "Banco": "100.00"}
    assert (
        await client.delete(f"/movements/{transfer['id']}", headers=alice)
    ).status_code == 404


async def test_transfer_create_validation(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    category = await _create_category(client, alice)
    bank = await _create_account(client, alice, "Banco", "100.00")
    cash = next(
        item
        for item in (await client.get("/accounts/", headers=alice)).json()["body"]
        if item["name"] == "Efectivo"
    )
    bob_account = (
        await client.get("/accounts/", headers=bob)
    ).json()["body"][0]

    same = await _transfer_payload(client, alice, bank["id"], bank["id"])
    assert same.status_code == 422
    assert "Invalid transfer" in same.json()["body"]["message"]

    payload = {
        "type": "transfer",
        "account_id": bank["id"],
        "transfer_account_id": cash["id"],
        "amount": "10.00",
    }
    invalid_payloads = [
        {k: v for k, v in payload.items() if k != "transfer_account_id"},
        {**payload, "category_id": category["id"]},
        {**payload, "type": "expense"},
        {**payload, "type": "income", "category_id": category["id"]},
        {**payload, "amount": "0"},
        {**payload, "currency": "USD"},
    ]
    for invalid in invalid_payloads:
        response = await client.post("/movements/", json=invalid, headers=alice)
        assert response.status_code == 422, invalid

    income_with_destination = await client.post(
        "/movements/",
        json={
            "type": "income",
            "category_id": category["id"],
            "account_id": bank["id"],
            "transfer_account_id": cash["id"],
            "amount": "10.00",
        },
        headers=alice,
    )
    assert income_with_destination.status_code == 422

    foreign_destination = await _transfer_payload(
        client, alice, bank["id"], bob_account["id"], amount="1.00"
    )
    unknown_destination = await _transfer_payload(
        client, alice, bank["id"], str(uuid4()), amount="1.00"
    )
    assert foreign_destination.status_code == 422
    assert foreign_destination.json() == unknown_destination.json()

    foreign_source = await _transfer_payload(
        client, alice, bob_account["id"], cash["id"], amount="1.00"
    )
    assert foreign_source.status_code == 422

    unauthenticated = await client.post("/movements/", json=payload)
    assert unauthenticated.status_code == 401
    assert (await _balances(client, alice))["Banco"] == "100.00"


async def test_transfer_update_rules(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    category = await _create_category(client, alice)
    bank = await _create_account(client, alice, "Banco", "100.00")
    savings = await _create_account(client, alice, "Ahorros", "0.00")
    cash = next(
        item
        for item in (await client.get("/accounts/", headers=alice)).json()["body"]
        if item["name"] == "Efectivo"
    )
    bob_account = (
        await client.get("/accounts/", headers=bob)
    ).json()["body"][0]
    transfer = (
        await _transfer_payload(client, alice, bank["id"], cash["id"])
    ).json()["body"]
    expense = await _create_movement(
        client, alice, category["id"], bank["id"],
        movement_type="expense", amount="5.00",
    )

    changed = await client.patch(
        f"/movements/{transfer['id']}",
        json={
            "amount": "45.55",
            "account_id": cash["id"],
            "transfer_account_id": bank["id"],
            "occurred_at": "2026-06-01",
            "description": "  Retiro  ",
        },
        headers=alice,
    )
    assert changed.status_code == 200, changed.text
    body = changed.json()["body"]
    assert body["amount"] == "45.55"
    assert body["account_id"] == cash["id"]
    assert body["transfer_account_id"] == bank["id"]
    assert body["occurred_at"] == "2026-06-01"
    assert body["description"] == "Retiro"
    assert body["category_id"] is None

    # Both accounts are checked after the update: source == destination fails.
    for bad_changes in (
        {"account_id": bank["id"], "transfer_account_id": bank["id"]},
        {"transfer_account_id": cash["id"], "account_id": cash["id"]},
        {"transfer_account_id": bob_account["id"]},
        {"transfer_account_id": None},
        {"category_id": category["id"]},
        {"type": "expense", "category_id": category["id"]},
    ):
        response = await client.patch(
            f"/movements/{transfer['id']}", json=bad_changes, headers=alice
        )
        assert response.status_code == 422, bad_changes

    for bad_income_change in (
        {"type": "transfer", "transfer_account_id": savings["id"]},
        {"transfer_account_id": savings["id"]},
    ):
        response = await client.patch(
            f"/movements/{expense['id']}", json=bad_income_change, headers=alice
        )
        assert response.status_code == 422, bad_income_change

    listed = (await client.get("/movements/", headers=alice)).json()["body"]
    stored_transfer = next(
        item for item in listed if item["id"] == transfer["id"]
    )
    assert stored_transfer["account_id"] == cash["id"]
    assert stored_transfer["transfer_account_id"] == bank["id"]
    assert stored_transfer["amount"] == "45.55"

    foreign_patch = await client.patch(
        f"/movements/{transfer['id']}", json={"amount": "1.00"}, headers=bob
    )
    foreign_delete = await client.delete(
        f"/movements/{transfer['id']}", headers=bob
    )
    assert foreign_patch.status_code == 404
    assert foreign_delete.status_code == 404

    balances = await _balances(client, alice)
    assert balances["Efectivo"] == "-45.55"
    assert balances["Banco"] == "140.55"
    assert balances["Ahorros"] == "0.00"
    assert savings["balance"] == "0.00"
