import asyncio
from datetime import date
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker


def _next_month_start(today: date) -> date:
    if today.month == 12:
        return date(today.year + 1, 1, 1)
    return date(today.year, today.month + 1, 1)


async def _create_category(client, headers, name="Food"):
    response = await client.post("/categories/", json={"name": name}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _create_account(client, headers, name="Banco"):
    response = await client.post(
        "/accounts/",
        json={"name": name, "opening_balance": "0.00"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _default_account_id(client, headers):
    response = await client.get("/accounts/", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["body"][0]["id"]


async def _create_template(
    client,
    headers,
    category_id,
    account_id,
    *,
    template_type="expense",
    amount="50.00",
    description="Rent",
    start_date="2024-01-31",
    end_date=None,
):
    payload = {
        "type": template_type,
        "category_id": category_id,
        "account_id": account_id,
        "amount": amount,
        "description": description,
        "start_date": start_date,
    }
    if end_date is not None:
        payload["end_date"] = end_date
    response = await client.post(
        "/recurring-movements/", json=payload, headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _generate(client, headers):
    response = await client.post("/recurring-movements/generate", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["body"]


async def test_recurring_template_crud_and_schedule_immutability(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    food = await _create_category(client, alice)
    account_id = await _default_account_id(client, alice)

    created = await _create_template(
        client,
        alice,
        food["id"],
        account_id,
        amount="50.005",
        description="  Rent  ",
        start_date="2024-01-31",
        end_date="2024-03-31",
    )
    assert created["type"] == "expense"
    assert created["category_id"] == food["id"]
    assert created["account_id"] == account_id
    assert created["amount"] == "50.01"
    assert created["description"] == "Rent"
    assert created["start_date"] == "2024-01-31"
    assert created["end_date"] == "2024-03-31"

    listed = await client.get("/recurring-movements/", headers=alice)
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()["body"]] == [created["id"]]
    fetched = await client.get(
        f"/recurring-movements/{created['id']}", headers=alice
    )
    assert fetched.status_code == 200
    assert fetched.json()["body"] == created

    updated = await client.patch(
        f"/recurring-movements/{created['id']}",
        json={
            "amount": "45.555",
            "description": None,
            "end_date": None,
        },
        headers=alice,
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()["body"]
    assert body["amount"] == "45.56"
    assert body["description"] is None
    assert body["end_date"] is None

    for immutable in (
        {"start_date": "2024-02-01"},
        {"type": "income"},
    ):
        response = await client.patch(
            f"/recurring-movements/{created['id']}",
            json=immutable,
            headers=alice,
        )
        assert response.status_code == 422, immutable

    for explicit_null in (
        {"amount": None},
        {"category_id": None},
        {"account_id": None},
    ):
        response = await client.patch(
            f"/recurring-movements/{created['id']}",
            json=explicit_null,
            headers=alice,
        )
        assert response.status_code == 422, explicit_null

    deleted = await client.delete(
        f"/recurring-movements/{created['id']}", headers=alice
    )
    assert deleted.status_code == 200
    assert deleted.json()["body"] == {
        "message": "Recurring movement deactivated"
    }
    assert (await client.get("/recurring-movements/", headers=alice)).json()[
        "body"
    ] == []
    assert (
        await client.get(f"/recurring-movements/{created['id']}", headers=alice)
    ).status_code == 404
    assert (
        await client.delete(
            f"/recurring-movements/{created['id']}", headers=alice
        )
    ).status_code == 404


async def test_recurring_template_validation_ownership_and_auth(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    food = await _create_category(client, alice)
    bob_food = await _create_category(client, bob)
    account_id = await _default_account_id(client, alice)
    bob_account_id = await _default_account_id(client, bob)

    base = {
        "type": "expense",
        "category_id": food["id"],
        "account_id": account_id,
        "amount": "10.00",
        "start_date": "2024-01-31",
    }
    for payload in (
        {**base, "type": "transfer"},
        {**base, "end_date": "2024-01-30"},
        {**base, "amount": "0"},
        {**base, "amount": "-1.00"},
        {**base, "amount": "1e30"},
        {**base, "start_date": "2024-02-30"},
        {**base, "description": "a" * 256},
        {**base, "currency": "USD"},
        {k: v for k, v in base.items() if k != "start_date"},
        {**base, "category_id": None},
    ):
        response = await client.post(
            "/recurring-movements/", json=payload, headers=alice
        )
        assert response.status_code == 422, payload

    foreign_category = await client.post(
        "/recurring-movements/",
        json={**base, "category_id": bob_food["id"]},
        headers=alice,
    )
    unknown_category = await client.post(
        "/recurring-movements/",
        json={**base, "category_id": str(uuid4())},
        headers=alice,
    )
    assert foreign_category.status_code == 422
    assert unknown_category.status_code == 422
    assert foreign_category.json() == unknown_category.json()

    foreign_account = await client.post(
        "/recurring-movements/",
        json={**base, "account_id": bob_account_id},
        headers=alice,
    )
    unknown_account = await client.post(
        "/recurring-movements/",
        json={**base, "account_id": str(uuid4())},
        headers=alice,
    )
    assert foreign_account.status_code == 422
    assert unknown_account.status_code == 422
    assert foreign_account.json() == unknown_account.json()

    income = await _create_template(
        client, alice, food["id"], account_id, template_type="income"
    )
    own_foreign = await client.get(
        f"/recurring-movements/{income['id']}", headers=bob
    )
    for method, path, payload in (
        ("get", f"/recurring-movements/{income['id']}", None),
        (
            "patch",
            f"/recurring-movements/{income['id']}",
            {"amount": "1.00"},
        ),
        ("delete", f"/recurring-movements/{income['id']}", None),
    ):
        kwargs = {"headers": bob}
        if payload is not None:
            kwargs["json"] = payload
        response = await getattr(client, method)(path, **kwargs)
        assert response.status_code == 404, (method, response.text)
    assert own_foreign.status_code == 404
    assert (await client.get("/recurring-movements/", headers=bob)).json()[
        "body"
    ] == []

    for bad_patch in (
        {"end_date": "2024-01-30"},
        {"category_id": bob_food["id"]},
        {"account_id": bob_account_id},
    ):
        response = await client.patch(
            f"/recurring-movements/{income['id']}",
            json=bad_patch,
            headers=alice,
        )
        assert response.status_code == 422, bad_patch

    missing_id = uuid4()
    assert (
        await client.get(f"/recurring-movements/{missing_id}", headers=alice)
    ).status_code == 404


async def test_recurring_routes_require_authentication(client):
    template_id = uuid4()
    for method, path, payload in (
        ("get", "/recurring-movements/", None),
        (
            "post",
            "/recurring-movements/",
            {
                "type": "expense",
                "category_id": str(uuid4()),
                "account_id": str(uuid4()),
                "amount": "1.00",
                "start_date": "2024-01-01",
            },
        ),
        ("get", "/recurring-movements/due", None),
        ("post", "/recurring-movements/generate", None),
        ("get", f"/recurring-movements/{template_id}", None),
        (
            "patch",
            f"/recurring-movements/{template_id}",
            {"amount": "1.00"},
        ),
        ("delete", f"/recurring-movements/{template_id}", None),
    ):
        kwargs = {}
        if payload is not None:
            kwargs["json"] = payload
        response = await getattr(client, method)(path, **kwargs)
        assert response.status_code == 401, (method, path)


async def test_generate_creates_monthly_occurrences_clamped_to_month_end(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    food = await _create_category(client, alice)
    account_id = await _default_account_id(client, alice)
    template = await _create_template(
        client,
        alice,
        food["id"],
        account_id,
        amount="50.00",
        description="Rent",
        start_date="2024-01-31",
        end_date="2024-03-31",
    )

    result = await _generate(client, alice)
    assert result["generated_count"] == 3
    movements = result["movements"]
    assert [item["occurred_at"] for item in movements] == [
        "2024-01-31",
        "2024-02-29",
        "2024-03-31",
    ]
    assert [item["scheduled_occurrence_date"] for item in movements] == [
        "2024-01-31",
        "2024-02-29",
        "2024-03-31",
    ]
    for item in movements:
        assert item["type"] == "expense"
        assert item["category_id"] == food["id"]
        assert item["account_id"] == account_id
        assert item["amount"] == "50.00"
        assert item["currency"] == "COP"
        assert item["description"] == "Rent"
        assert item["recurring_movement_id"] == template["id"]

    second = await _generate(client, alice)
    assert second == {"generated_count": 0, "movements": []}
    listed = await client.get("/movements/", headers=alice)
    assert len(listed.json()["body"]) == 3


async def test_generate_never_creates_future_occurrences_and_respects_today(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    food = await _create_category(client, alice)
    account_id = await _default_account_id(client, alice)
    today = date.today()  # noqa: DTZ011 - match service local-date cutoff.

    await _create_template(
        client,
        alice,
        food["id"],
        account_id,
        start_date=_next_month_start(today).isoformat(),
        end_date="2999-12-31",
    )
    await _create_template(
        client,
        alice,
        food["id"],
        account_id,
        start_date=date(today.year, today.month, 1).isoformat(),
        end_date="2999-12-31",
    )

    result = await _generate(client, alice)
    assert result["generated_count"] == 1
    movement = result["movements"][0]
    assert movement["occurred_at"] == date(today.year, today.month, 1).isoformat()
    assert date.fromisoformat(movement["occurred_at"]) <= today


async def test_generated_occurrences_stay_materialized_after_edit_or_soft_delete(
    client, create_user_fixture, auth_headers, db_session
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    food = await _create_category(client, alice)
    account_id = await _default_account_id(client, alice)
    await _create_template(
        client,
        alice,
        food["id"],
        account_id,
        start_date="2024-01-31",
        end_date="2024-02-29",
    )
    generated = (await _generate(client, alice))["movements"]
    january, february = generated

    edited = await client.patch(
        f"/movements/{january['id']}",
        json={"occurred_at": "2024-06-05", "amount": "99.00"},
        headers=alice,
    )
    assert edited.status_code == 200, edited.text
    deleted = await client.delete(f"/movements/{february['id']}", headers=alice)
    assert deleted.status_code == 200

    result = await _generate(client, alice)
    assert result == {"generated_count": 0, "movements": []}
    listed = (await client.get("/movements/", headers=alice)).json()["body"]
    assert len(listed) == 1
    assert listed[0]["id"] == january["id"]
    assert listed[0]["occurred_at"] == "2024-06-05"
    assert listed[0]["amount"] == "99.00"
    assert listed[0]["scheduled_occurrence_date"] == "2024-01-31"

    row = (
        await db_session.execute(
            text(
                "SELECT deleted_at, scheduled_occurrence_date FROM movements "
                "WHERE id = :id"
            ).bindparams(id=UUID(february["id"]))
        )
    ).one()
    assert row.deleted_at is not None
    assert row.scheduled_occurrence_date == date(2024, 2, 29)


async def test_template_edits_affect_only_unmaterialized_occurrences(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    food = await _create_category(client, alice, "Food")
    travel = await _create_category(client, alice, "Travel")
    account_id = await _default_account_id(client, alice)
    bank = await _create_account(client, alice, "Banco")
    template = await _create_template(
        client,
        alice,
        food["id"],
        account_id,
        amount="50.00",
        description="Old",
        start_date="2024-01-31",
        end_date="2024-01-31",
    )
    first = (await _generate(client, alice))["movements"]
    assert len(first) == 1
    assert first[0]["amount"] == "50.00"

    patched = await client.patch(
        f"/recurring-movements/{template['id']}",
        json={
            "amount": "75.00",
            "category_id": travel["id"],
            "account_id": bank["id"],
            "description": "Updated",
            "end_date": "2024-02-29",
        },
        headers=alice,
    )
    assert patched.status_code == 200, patched.text
    second = await _generate(client, alice)
    assert second["generated_count"] == 1
    movement = second["movements"][0]
    assert movement["occurred_at"] == "2024-02-29"
    assert movement["amount"] == "75.00"
    assert movement["category_id"] == travel["id"]
    assert movement["account_id"] == bank["id"]
    assert movement["description"] == "Updated"

    listed = {
        item["id"]: item
        for item in (await client.get("/movements/", headers=alice)).json()["body"]
    }
    old = listed[first[0]["id"]]
    assert old["amount"] == "50.00"
    assert old["category_id"] == food["id"]
    assert old["account_id"] == account_id
    assert old["description"] == "Old"


async def test_deactivation_stops_generation_and_unused_templates_do_not_block_deletes(
    client, create_user_fixture, auth_headers, db_session
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")

    # A template with generated movements stays referenced for audit.
    subscriptions = await _create_category(client, alice, "Subscriptions")
    bank = await _create_account(client, alice, "Banco")
    materialized = await _create_template(
        client,
        alice,
        subscriptions["id"],
        bank["id"],
        start_date="2024-01-31",
        end_date="2024-04-30",
    )
    generated = (await _generate(client, alice))["movements"]
    assert len(generated) == 4
    response = await client.delete(
        f"/recurring-movements/{materialized['id']}", headers=alice
    )
    assert response.status_code == 200
    assert (await _generate(client, alice))["generated_count"] == 0
    assert len(
        (await client.get("/movements/", headers=alice)).json()["body"]
    ) == 4
    template_row = (
        await db_session.execute(
            text(
                "SELECT deleted_at FROM recurring_movements WHERE id = :id"
            ).bindparams(id=UUID(materialized["id"]))
        )
    ).one()
    assert template_row.deleted_at is not None
    assert (
        await client.delete(f"/categories/{subscriptions['id']}", headers=alice)
    ).status_code == 409
    assert (
        await client.delete(f"/accounts/{bank['id']}", headers=alice)
    ).status_code == 409

    # An active template blocks deleting its category/account even before any
    # occurrence exists; deactivating it unblocks an otherwise unused pair.
    unused_category = await _create_category(client, alice, "Unused")
    unused_account = await _create_account(client, alice, "Unused Bank")
    unused = await _create_template(
        client,
        alice,
        unused_category["id"],
        unused_account["id"],
        start_date="2999-01-01",
    )
    assert (
        await client.delete(
            f"/categories/{unused_category['id']}", headers=alice
        )
    ).status_code == 409
    assert (
        await client.delete(
            f"/accounts/{unused_account['id']}", headers=alice
        )
    ).status_code == 409
    deactivated = await client.delete(
        f"/recurring-movements/{unused['id']}", headers=alice
    )
    assert deactivated.status_code == 200
    assert (
        await client.delete(
            f"/categories/{unused_category['id']}", headers=alice
        )
    ).status_code == 200
    assert (
        await client.delete(
            f"/accounts/{unused_account['id']}", headers=alice
        )
    ).status_code == 200


async def test_generation_is_owner_scoped(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    alice_food = await _create_category(client, alice)
    bob_food = await _create_category(client, bob)
    alice_account = await _default_account_id(client, alice)
    bob_account = await _default_account_id(client, bob)
    await _create_template(
        client, alice, alice_food["id"], alice_account,
        start_date="2024-01-31", end_date="2024-02-29",
    )
    await _create_template(
        client, bob, bob_food["id"], bob_account,
        start_date="2024-01-31", end_date="2024-02-29",
    )

    alice_result = await _generate(client, alice)
    assert alice_result["generated_count"] == 2
    assert (await client.get("/movements/", headers=bob)).json()["body"] == []
    bob_result = await _generate(client, bob)
    assert bob_result["generated_count"] == 2
    assert len(
        (await client.get("/movements/", headers=alice)).json()["body"]
    ) == 2


async def test_due_count_matches_generation_without_writing(
    client, create_user_fixture, auth_headers
):
    async def due(headers):
        response = await client.get("/recurring-movements/due", headers=headers)
        assert response.status_code == 200, response.text
        return response.json()["body"]

    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    food = await _create_category(client, alice)
    account_id = await _default_account_id(client, alice)
    assert await due(alice) == {"due_count": 0}

    await _create_template(
        client, alice, food["id"], account_id,
        start_date="2024-01-31", end_date="2024-03-31",
    )
    await _create_template(
        client, alice, food["id"], account_id, start_date="2999-01-01",
    )
    assert await due(alice) == {"due_count": 3}
    assert await due(alice) == {"due_count": 3}
    assert await due(bob) == {"due_count": 0}
    assert (await client.get("/movements/", headers=alice)).json()["body"] == []

    generated = await _generate(client, alice)
    assert generated["generated_count"] == 3
    assert await due(alice) == {"due_count": 0}

    # A soft-deleted occurrence is not generated again, so it is not due either.
    await client.delete(
        f"/movements/{generated['movements'][0]['id']}", headers=alice
    )
    assert await due(alice) == {"due_count": 0}

    # Partly generated: only the missing month counts. Deactivated: none do.
    partial = await _create_template(
        client, alice, food["id"], account_id,
        start_date="2024-01-31", end_date="2024-01-31",
    )
    await _generate(client, alice)
    patched = await client.patch(
        f"/recurring-movements/{partial['id']}",
        json={"end_date": "2024-02-29"},
        headers=alice,
    )
    assert patched.status_code == 200, patched.text
    assert await due(alice) == {"due_count": 1}
    await client.delete(f"/recurring-movements/{partial['id']}", headers=alice)
    assert await due(alice) == {"due_count": 0}


async def test_concurrent_generation_never_duplicates_occurrences(
    client, create_user_fixture, auth_headers, engine
):
    from backend.services import recurring_service

    alice_user = await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    food = await _create_category(client, alice)
    account_id = await _default_account_id(client, alice)
    await _create_template(
        client,
        alice,
        food["id"],
        account_id,
        start_date="2024-01-31",
        end_date="2024-03-31",
    )

    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def run_generation():
        async with session_factory() as session:
            return await recurring_service.generate_due_movements(
                session, alice_user.id
            )

    first, second = await asyncio.gather(
        run_generation(), run_generation()
    )
    assert len(first) + len(second) == 3
    listed = await client.get("/movements/", headers=alice)
    assert len(listed.json()["body"]) == 3
    dates = sorted(item["occurred_at"] for item in listed.json()["body"])
    assert dates == ["2024-01-31", "2024-02-29", "2024-03-31"]
