from uuid import UUID, uuid4

from sqlalchemy import text


async def _create_category(client, headers, name="Food"):
    response = await client.post("/categories/", json={"name": name}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _default_account_id(client, headers):
    response = await client.get("/accounts/", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["body"][0]["id"]


async def _create_budget(
    client, headers, category_id, period="2026-01", amount="100.00"
):
    response = await client.post(
        "/budgets/",
        json={
            "category_id": category_id,
            "period": period,
            "amount": amount,
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _create_movement(
    client,
    headers,
    category_id,
    account_id,
    *,
    movement_type="expense",
    amount="10.00",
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


async def test_budget_progress_is_derived_from_matching_expenses_only(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    food = await _create_category(client, alice, "Food")
    other = await _create_category(client, alice, "Travel")
    account_id = await _default_account_id(client, alice)
    bank = (
        await client.post(
            "/accounts/", json={"name": "Banco", "opening_balance": "0.00"}, headers=alice
        )
    ).json()["body"]

    await _create_budget(client, alice, food["id"], period="2026-01", amount="100.00")
    await _create_movement(
        client, alice, food["id"], account_id, amount="30.25", occurred_at="2026-01-01"
    )
    await _create_movement(
        client, alice, food["id"], account_id, amount="7.00", occurred_at="2026-01-31"
    )
    # Income, transfers, other categories, other months and soft-deleted rows
    # do not consume the budget.
    await _create_movement(
        client,
        alice,
        food["id"],
        account_id,
        movement_type="income",
        amount="50.00",
        occurred_at="2026-01-15",
    )
    transfer = await client.post(
        "/movements/",
        json={
            "type": "transfer",
            "account_id": account_id,
            "transfer_account_id": bank["id"],
            "amount": "20.00",
            "occurred_at": "2026-01-16",
        },
        headers=alice,
    )
    assert transfer.status_code == 201, transfer.text
    await _create_movement(
        client, alice, other["id"], account_id, amount="9.00", occurred_at="2026-01-17"
    )
    await _create_movement(
        client, alice, food["id"], account_id, amount="11.00", occurred_at="2026-02-01"
    )
    await _create_movement(
        client, alice, food["id"], account_id, amount="12.00", occurred_at="2025-12-31"
    )
    deleted = await _create_movement(
        client, alice, food["id"], account_id, amount="13.00", occurred_at="2026-01-18"
    )
    deleted_response = await client.delete(
        f"/movements/{deleted['id']}", headers=alice
    )
    assert deleted_response.status_code == 200

    listed = await client.get("/budgets/", headers=alice)
    assert listed.status_code == 200
    assert len(listed.json()["body"]) == 1
    assert listed.json()["body"][0] == {
        "id": listed.json()["body"][0]["id"],
        "category_id": food["id"],
        "period": "2026-01",
        "amount": "100.00",
        "spent": "37.25",
        "remaining": "62.75",
        "currency": "COP",
    }

    # A budget month never carries over: February has no budget unless created.
    february = await client.post(
        "/budgets/",
        json={"category_id": food["id"], "period": "2026-02", "amount": "50.00"},
        headers=alice,
    )
    assert february.status_code == 201
    assert february.json()["body"]["spent"] == "11.00"
    assert february.json()["body"]["remaining"] == "39.00"


async def test_budget_list_filters_by_period_within_the_owner(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    food = await _create_category(client, alice, "Food")
    bob_food = await _create_category(client, bob, "Food")
    account_id = await _default_account_id(client, alice)
    january = await _create_budget(client, alice, food["id"], period="2026-01")
    february = await _create_budget(client, alice, food["id"], period="2026-02")
    await _create_budget(client, bob, bob_food["id"], period="2026-01")
    await _create_budget(client, bob, bob_food["id"], period="2026-03")
    await _create_movement(client, alice, food["id"], account_id, amount="30.25")

    async def listed(query=""):
        response = await client.get(f"/budgets/{query}", headers=alice)
        assert response.status_code == 200, response.text
        return response.json()["body"]

    # Same rows and values as the unfiltered list, only fewer.
    everything = await listed()
    assert [item["id"] for item in everything] == [february["id"], january["id"]]
    assert everything[1]["spent"] == "30.25"
    assert await listed("?period=2026-01") == [everything[1]]
    assert await listed("?period=2026-02") == [everything[0]]
    # Only Bob has a budget in March.
    assert await listed("?period=2026-03") == []

    for period in ("", "2026", "2026-1", "2026-13", "2026-00", "2026-01-01", "bad"):
        response = await client.get(f"/budgets/?period={period}", headers=alice)
        assert response.status_code == 422, period


async def test_budget_spent_can_exceed_amount_and_remaining_is_negative(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    food = await _create_category(client, alice, "Food")
    account_id = await _default_account_id(client, alice)
    await _create_budget(client, alice, food["id"], period="2026-03", amount="10.00")
    await _create_movement(
        client, alice, food["id"], account_id, amount="25.505", occurred_at="2026-03-05"
    )

    listed = await client.get("/budgets/", headers=alice)
    assert listed.status_code == 200
    budget = listed.json()["body"][0]
    assert budget["spent"] == "25.51"
    assert budget["remaining"] == "-15.51"


async def test_budget_crud_uniqueness_and_category_deletion_cascade(
    client, create_user_fixture, auth_headers, db_session
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    food = await _create_category(client, alice, "Food")
    travel = await _create_category(client, alice, "Travel")
    bob_food = await _create_category(client, bob, "Food")

    created = await _create_budget(
        client, alice, food["id"], period="2026-01", amount="100.00"
    )
    duplicate = await client.post(
        "/budgets/",
        json={"category_id": food["id"], "period": "2026-01", "amount": "20.00"},
        headers=alice,
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["status"] == 409

    # Another owner can define the same category/period in their own ledger.
    bob_budget = await _create_budget(
        client, bob, bob_food["id"], period="2026-01", amount="20.00"
    )

    fetched = await client.get(f"/budgets/{created['id']}", headers=alice)
    assert fetched.status_code == 200
    assert fetched.json()["body"]["id"] == created["id"]

    # Changing to another category/period that already exists conflicts.
    second = await _create_budget(
        client, alice, travel["id"], period="2026-02", amount="75.00"
    )
    conflict = await client.patch(
        f"/budgets/{second['id']}",
        json={"category_id": food["id"], "period": "2026-01"},
        headers=alice,
    )
    assert conflict.status_code == 409

    updated = await client.patch(
        f"/budgets/{created['id']}",
        json={"amount": "123.456", "period": "2026-04"},
        headers=alice,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["body"]["amount"] == "123.46"
    assert updated.json()["body"]["period"] == "2026-04"
    assert updated.json()["body"]["spent"] == "0.00"

    # Owner isolation: Bob neither lists nor mutates Alice's budgets.
    assert [item["id"] for item in (await client.get("/budgets/", headers=bob)).json()["body"]] == [
        bob_budget["id"]
    ]
    for method, path, payload in (
        ("get", f"/budgets/{created['id']}", None),
        ("patch", f"/budgets/{created['id']}", {"amount": "1.00"}),
        ("delete", f"/budgets/{created['id']}", None),
    ):
        kwargs = {"headers": bob}
        if payload is not None:
            kwargs["json"] = payload
        response = await getattr(client, method)(path, **kwargs)
        assert response.status_code == 404, (method, response.text)

    deleted = await client.delete(f"/budgets/{second['id']}", headers=alice)
    assert deleted.status_code == 200
    assert deleted.json()["body"] == {"message": "Budget deleted"}
    assert (
        await client.get(f"/budgets/{second['id']}", headers=alice)
    ).status_code == 404

    # Deleting an otherwise allowed category cascades to its budgets.
    category_delete = await client.delete(f"/categories/{food['id']}", headers=alice)
    assert category_delete.status_code == 200, category_delete.text
    assert (
        await client.get(f"/budgets/{created['id']}", headers=alice)
    ).status_code == 404
    remaining = await db_session.scalar(
        text("SELECT count(*) FROM budgets WHERE id = :id").bindparams(
            id=UUID(created["id"])
        )
    )
    assert remaining == 0


async def test_budget_category_with_movements_still_blocks_delete(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    food = await _create_category(client, alice, "Food")
    account_id = await _default_account_id(client, alice)
    await _create_budget(client, alice, food["id"], period="2026-01", amount="100.00")
    await _create_movement(client, alice, food["id"], account_id, amount="5.00")
    response = await client.delete(f"/categories/{food['id']}", headers=alice)
    assert response.status_code == 409


async def test_budget_validation_and_ownership_errors(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    food = await _create_category(client, alice, "Food")
    bob_food = await _create_category(client, bob, "Food")

    for payload in (
        {"category_id": food["id"], "period": "2026-01", "amount": "0"},
        {"category_id": food["id"], "period": "2026-01", "amount": "-5.00"},
        {"category_id": food["id"], "period": "2026-01", "amount": "1e30"},
        {"category_id": food["id"], "period": "2026-13", "amount": "10.00"},
        {"category_id": food["id"], "period": "2026-00", "amount": "10.00"},
        {"category_id": food["id"], "period": "2026-1", "amount": "10.00"},
        {"category_id": food["id"], "period": "0000-01", "amount": "10.00"},
        {"category_id": food["id"], "period": "bad", "amount": "10.00"},
    ):
        response = await client.post("/budgets/", json=payload, headers=alice)
        assert response.status_code == 422, payload

    foreign = await client.post(
        "/budgets/",
        json={"category_id": bob_food["id"], "period": "2026-01", "amount": "10.00"},
        headers=alice,
    )
    unknown = await client.post(
        "/budgets/",
        json={"category_id": str(uuid4()), "period": "2026-01", "amount": "10.00"},
        headers=alice,
    )
    assert foreign.status_code == 422
    assert unknown.status_code == 422
    assert foreign.json() == unknown.json()

    created = await _create_budget(client, alice, food["id"])
    for payload in ({"amount": None}, {"period": None}, {"category_id": None}):
        response = await client.patch(
            f"/budgets/{created['id']}", json=payload, headers=alice
        )
        assert response.status_code == 422, payload

    missing_id = uuid4()
    assert (await client.get(f"/budgets/{missing_id}", headers=alice)).status_code == 404
    assert (
        await client.patch(f"/budgets/{missing_id}", json={"amount": "1.00"}, headers=alice)
    ).status_code == 404
    assert (await client.delete(f"/budgets/{missing_id}", headers=alice)).status_code == 404


async def test_budget_routes_require_authentication(client):
    budget_id = uuid4()
    assert (await client.get("/budgets/")).status_code == 401
    assert (
        await client.post(
            "/budgets/",
            json={"category_id": str(uuid4()), "period": "2026-01", "amount": "1.00"},
        )
    ).status_code == 401
    assert (await client.get(f"/budgets/{budget_id}")).status_code == 401
    assert (
        await client.patch(f"/budgets/{budget_id}", json={"amount": "1.00"})
    ).status_code == 401
    assert (await client.delete(f"/budgets/{budget_id}")).status_code == 401
