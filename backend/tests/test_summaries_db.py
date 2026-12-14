async def _create_category(client, headers, name):
    response = await client.post(
        "/categories/",
        json={"name": name},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _create_movement(
    client,
    headers,
    category_id,
    *,
    movement_type="expense",
    amount="10.00",
    occurred_at=None,
):
    accounts = (await client.get("/accounts/", headers=headers)).json()["body"]
    payload = {
        "type": movement_type,
        "category_id": str(category_id),
        "account_id": accounts[0]["id"],
        "amount": amount,
    }
    if occurred_at is not None:
        payload["occurred_at"] = occurred_at
    response = await client.post("/movements/", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _summary(client, headers, **params):
    response = await client.get("/movements/summary", headers=headers, params=params)
    assert response.status_code == 200, response.text
    return response.json()["body"]


async def test_summary_is_empty_for_a_new_user(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    headers = await auth_headers("alice@example.com")

    body = await _summary(client, headers)

    assert body["currency"] == "COP"
    assert body["total_income"] == "0.00"
    assert body["total_expense"] == "0.00"
    assert body["balance"] == "0.00"
    assert body["by_category"] == []
    assert body["by_period"] == []


async def test_summary_totals_and_balance_are_exact(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    headers = await auth_headers("alice@example.com")
    category = await _create_category(client, headers, "Food")

    await _create_movement(
        client, headers, category["id"], movement_type="income", amount="100.50"
    )
    await _create_movement(
        client, headers, category["id"], movement_type="income", amount="9.99"
    )
    await _create_movement(client, headers, category["id"], amount="20.25")
    await _create_movement(client, headers, category["id"], amount="0.75")

    body = await _summary(client, headers)

    assert body["total_income"] == "110.49"
    assert body["total_expense"] == "21.00"
    assert body["balance"] == "89.49"


async def test_summary_sums_decimals_without_binary_float_error(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    headers = await auth_headers("alice@example.com")
    category = await _create_category(client, headers, "Food")

    for amount in ("33.33", "33.33", "33.34"):
        await _create_movement(client, headers, category["id"], amount=amount)
    await _create_movement(client, headers, category["id"], amount="0.10")
    await _create_movement(client, headers, category["id"], amount="0.20")

    body = await _summary(client, headers)

    assert body["total_expense"] == "100.30"
    assert body["balance"] == "-100.30"


async def test_summary_excludes_soft_deleted_movements(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    headers = await auth_headers("alice@example.com")
    category = await _create_category(client, headers, "Food")

    kept = await _create_movement(
        client, headers, category["id"], movement_type="income", amount="50.00"
    )
    removed = await _create_movement(client, headers, category["id"], amount="15.00")

    delete_response = await client.delete(
        f"/movements/{removed['id']}", headers=headers
    )
    assert delete_response.status_code == 200

    body = await _summary(client, headers)

    assert body["total_income"] == "50.00"
    assert body["total_expense"] == "0.00"
    assert body["balance"] == "50.00"
    assert [item["category_id"] for item in body["by_category"]] == [category["id"]]
    assert kept["type"] == "income"


async def test_summary_groups_and_orders_by_category_and_type(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    headers = await auth_headers("alice@example.com")
    food = await _create_category(client, headers, "Food")
    salary = await _create_category(client, headers, "Salary")

    await _create_movement(
        client, headers, food["id"], movement_type="expense", amount="10.00"
    )
    await _create_movement(
        client, headers, food["id"], movement_type="expense", amount="5.50"
    )
    await _create_movement(
        client, headers, salary["id"], movement_type="income", amount="1000.00"
    )

    body = await _summary(client, headers)

    assert [
        (item["category_name"], item["type"], item["total"])
        for item in body["by_category"]
    ] == [
        ("Food", "expense", "15.50"),
        ("Salary", "income", "1000.00"),
    ]


async def test_summary_groups_by_month_and_filters_by_date_range(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    headers = await auth_headers("alice@example.com")
    category = await _create_category(client, headers, "Food")

    await _create_movement(
        client,
        headers,
        category["id"],
        movement_type="income",
        amount="100.00",
        occurred_at="2026-01-15",
    )
    await _create_movement(
        client,
        headers,
        category["id"],
        amount="10.00",
        occurred_at="2026-01-20",
    )
    await _create_movement(
        client,
        headers,
        category["id"],
        amount="25.00",
        occurred_at="2026-02-10",
    )

    full = await _summary(client, headers)
    assert [
        (item["period"], item["income"], item["expense"], item["balance"])
        for item in full["by_period"]
    ] == [
        ("2026-01", "100.00", "10.00", "90.00"),
        ("2026-02", "0.00", "25.00", "-25.00"),
    ]

    february = await _summary(
        client, headers, date_from="2026-02-01", date_to="2026-02-28"
    )
    assert february["date_from"] == "2026-02-01"
    assert february["date_to"] == "2026-02-28"
    assert february["total_income"] == "0.00"
    assert february["total_expense"] == "25.00"
    assert [item["period"] for item in february["by_period"]] == ["2026-02"]

    inclusive_bounds = await _summary(
        client, headers, date_from="2026-01-15", date_to="2026-01-20"
    )
    assert inclusive_bounds["total_income"] == "100.00"
    assert inclusive_bounds["total_expense"] == "10.00"


async def test_summary_is_scoped_to_the_actor(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")

    alice_category = await _create_category(client, alice, "Food")
    bob_category = await _create_category(client, bob, "Food")
    await _create_movement(client, alice, alice_category["id"], amount="10.00")
    await _create_movement(client, bob, bob_category["id"], amount="99.00")

    alice_body = await _summary(client, alice)

    assert alice_body["total_expense"] == "10.00"
    assert [item["category_id"] for item in alice_body["by_category"]] == [
        alice_category["id"]
    ]


async def test_summary_requires_authentication(client):
    response = await client.get("/movements/summary")

    assert response.status_code == 401


async def test_summary_rejects_inverted_date_range(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    headers = await auth_headers("alice@example.com")

    response = await client.get(
        "/movements/summary",
        headers=headers,
        params={"date_from": "2026-02-01", "date_to": "2026-01-01"},
    )

    assert response.status_code == 422
