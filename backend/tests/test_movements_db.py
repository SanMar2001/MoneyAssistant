from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select, text

from backend.models.movement import Movement, MovementType


async def _create_category(client, headers, name):
    response = await client.post(
        "/categories/",
        json={"name": name},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _default_account_id(client, headers):
    response = await client.get("/accounts/", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["body"][0]["id"]


async def _create_movement(
    client,
    headers,
    category_id,
    *,
    movement_type="expense",
    amount="10.00",
    **overrides,
):
    accounts = (await client.get("/accounts/", headers=headers)).json()["body"]
    payload = {
        "type": movement_type,
        "category_id": str(category_id),
        "account_id": accounts[0]["id"],
        "amount": amount,
        **overrides,
    }
    response = await client.post("/movements/", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def test_create_income_and_expense_are_scoped_to_the_actor(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")

    alice_category = await _create_category(client, alice, "Food")
    bob_category = await _create_category(client, bob, "Food")

    income = await _create_movement(
        client,
        alice,
        alice_category["id"],
        movement_type="income",
        amount="100.50",
    )
    expense = await _create_movement(
        client,
        alice,
        alice_category["id"],
        movement_type="expense",
        amount="20.25",
    )
    bob_movement = await _create_movement(
        client, bob, bob_category["id"], amount="7.00"
    )

    alice_list = await client.get("/movements/", headers=alice)
    bob_list = await client.get("/movements/", headers=bob)

    assert alice_list.status_code == 200
    assert bob_list.status_code == 200
    assert {item["id"] for item in alice_list.json()["body"]} == {
        income["id"],
        expense["id"],
    }
    assert [item["id"] for item in bob_list.json()["body"]] == [bob_movement["id"]]
    assert income["type"] == "income"
    assert expense["type"] == "expense"
    assert "user_id" not in alice_list.text
    assert "deleted_at" not in alice_list.text


async def test_admin_is_scoped_to_own_movements(
    client, create_admin_fixture, create_user_fixture, auth_headers
):
    admin_user = await create_admin_fixture(email="admin@example.com")
    user = await create_user_fixture(email="user@example.com")
    admin = await auth_headers("admin@example.com")
    user_headers = await auth_headers("user@example.com")

    admin_category = await _create_category(client, admin, "Admin")
    user_category = await _create_category(client, user_headers, "User")
    admin_movement = await _create_movement(client, admin, admin_category["id"])
    user_movement = await _create_movement(client, user_headers, user_category["id"])

    admin_list = await client.get("/movements/", headers=admin)

    assert [item["id"] for item in admin_list.json()["body"]] == [admin_movement["id"]]

    hijack = await client.patch(
        f"/movements/{user_movement['id']}",
        json={"amount": "1.00"},
        headers=admin,
    )
    assert hijack.status_code == 404
    assert admin_user.id != user.id


async def test_movement_routes_require_authentication(client):
    missing_id = uuid4()

    get_response = await client.get("/movements/")
    post_response = await client.post(
        "/movements/",
        json={
            "type": "expense",
            "category_id": str(uuid4()),
            "amount": "1.00",
        },
    )
    patch_response = await client.patch(
        f"/movements/{missing_id}", json={"amount": "1.00"}
    )
    delete_response = await client.delete(f"/movements/{missing_id}")
    invalid_token = await client.get(
        "/movements/", headers={"Authorization": "Bearer not-a-token"}
    )

    assert get_response.status_code == 401
    assert post_response.status_code == 401
    assert patch_response.status_code == 401
    assert delete_response.status_code == 401
    assert invalid_token.status_code == 401


async def test_foreign_movement_returns_404_identical_to_unknown(
    client, create_user_fixture, auth_headers, db_session
):
    alice_user = await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")

    alice_category = await _create_category(client, alice, "Food")
    movement = await _create_movement(client, alice, alice_category["id"])

    foreign_update = await client.patch(
        f"/movements/{movement['id']}",
        json={"amount": "1.00"},
        headers=bob,
    )
    unknown_update = await client.patch(
        f"/movements/{uuid4()}",
        json={"amount": "1.00"},
        headers=bob,
    )
    foreign_delete = await client.delete(f"/movements/{movement['id']}", headers=bob)
    unknown_delete = await client.delete(f"/movements/{uuid4()}", headers=bob)

    assert foreign_update.status_code == 404
    assert unknown_update.status_code == 404
    assert foreign_update.json() == unknown_update.json()
    assert foreign_delete.status_code == 404
    assert unknown_delete.status_code == 404
    assert foreign_delete.json() == unknown_delete.json()

    still_there = await db_session.scalar(
        select(func.count(Movement.id)).where(Movement.user_id == alice_user.id)
    )
    assert still_there == 1


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("10.005", "10.01"),
        ("2.675", "2.68"),
        ("0.005", "0.01"),
        ("10.10", "10.10"),
        ("10", "10.00"),
        ("999999999999.99", "999999999999.99"),
    ],
)
async def test_amount_is_quantized_half_up_and_stored_as_numeric(
    client, create_user_fixture, auth_headers, db_session, raw, expected
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")

    body = await _create_movement(client, alice, category["id"], amount=raw)

    assert isinstance(body["amount"], str)
    assert body["amount"] == expected

    stored = await db_session.scalar(
        select(Movement.amount).where(Movement.id == UUID(body["id"]))
    )
    assert stored == Decimal(expected)
    assert stored.as_tuple().exponent == -2
    assert stored > 0


async def test_amount_column_is_numeric_14_2(db_session):
    result = await db_session.execute(
        text(
            "SELECT data_type, numeric_precision, numeric_scale "
            "FROM information_schema.columns "
            "WHERE table_name = 'movements' AND column_name = 'amount'"
        )
    )

    assert result.one() == ("numeric", 14, 2)


@pytest.mark.parametrize(
    "raw",
    ["-1", "0", "0.004", "-0.001", "1000000000000.00", "1e100"],
)
async def test_non_positive_or_out_of_bounds_amount_returns_422(
    client, create_user_fixture, auth_headers, raw
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")
    account_id = await _default_account_id(client, alice)

    response = await client.post(
        "/movements/",
        json={
            "type": "expense",
            "category_id": category["id"],
            "account_id": account_id,
            "amount": raw,
        },
        headers=alice,
    )

    assert response.status_code == 422
    assert response.json()["status"] == 422


@pytest.mark.parametrize("raw", ["NaN", "Infinity", "-Infinity"])
async def test_non_finite_amount_is_rejected(
    client, create_user_fixture, auth_headers, raw
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")
    account_id = await _default_account_id(client, alice)

    response = await client.post(
        "/movements/",
        json={
            "type": "expense",
            "category_id": category["id"],
            "account_id": account_id,
            "amount": raw,
        },
        headers=alice,
    )

    assert response.status_code == 422


async def test_amount_serialization_is_lossless(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")

    body = await _create_movement(
        client, alice, category["id"], amount="999999999999.99"
    )

    assert body["amount"] == "999999999999.99"
    assert isinstance(body["amount"], str)


async def test_currency_defaults_to_cop_and_rejects_others(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")
    account_id = await _default_account_id(client, alice)

    defaulted = await _create_movement(client, alice, category["id"])

    assert defaulted["currency"] == "COP"

    for currency in ("USD", "usd", "cop", ""):
        response = await client.post(
            "/movements/",
            json={
                "type": "expense",
                "category_id": category["id"],
                "account_id": account_id,
                "amount": "1.00",
                "currency": currency,
            },
            headers=alice,
        )
        assert response.status_code == 422, currency
        assert response.json()["status"] == 422

    stored = await client.get("/movements/", headers=alice)
    assert [item["currency"] for item in stored.json()["body"]] == ["COP"]


async def test_occurred_at_defaults_to_today_and_persists_explicit_date(
    client, create_user_fixture, auth_headers, db_session
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")

    today_body = await _create_movement(client, alice, category["id"])
    explicit_body = await _create_movement(
        client,
        alice,
        category["id"],
        occurred_at="2026-01-15",
    )

    # The default "today" follows the server's local date, not UTC.
    local_today = datetime.now(UTC).astimezone().date()
    assert today_body["occurred_at"] == local_today.isoformat()
    assert explicit_body["occurred_at"] == "2026-01-15"

    stored = await db_session.scalar(
        select(Movement.occurred_at).where(Movement.id == UUID(explicit_body["id"]))
    )
    assert stored == date(2026, 1, 15)

    invalid = await client.post(
        "/movements/",
        json={
            "type": "expense",
            "category_id": category["id"],
            "amount": "1.00",
            "occurred_at": "2026-02-30",
        },
        headers=alice,
    )
    assert invalid.status_code == 422


async def test_movements_are_ordered_by_occurred_at_descending(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")

    first = await _create_movement(
        client, alice, category["id"], occurred_at="2026-01-01"
    )
    second = await _create_movement(
        client, alice, category["id"], occurred_at="2026-03-01"
    )
    third = await _create_movement(
        client, alice, category["id"], occurred_at="2026-02-01"
    )

    response = await client.get("/movements/", headers=alice)

    assert [item["id"] for item in response.json()["body"]] == [
        second["id"],
        third["id"],
        first["id"],
    ]


async def test_category_must_belong_to_the_same_user(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")

    alice_category = await _create_category(client, alice, "Food")
    bob_category = await _create_category(client, bob, "Food")
    account_id = await _default_account_id(client, alice)

    foreign = await client.post(
        "/movements/",
        json={
            "type": "expense",
            "category_id": bob_category["id"],
            "account_id": account_id,
            "amount": "1.00",
        },
        headers=alice,
    )
    unknown = await client.post(
        "/movements/",
        json={
            "type": "expense",
            "category_id": str(uuid4()),
            "account_id": account_id,
            "amount": "1.00",
        },
        headers=alice,
    )

    assert foreign.status_code == 422
    assert unknown.status_code == 422
    assert foreign.json() == unknown.json()

    movement = await _create_movement(client, alice, alice_category["id"])
    update_foreign = await client.patch(
        f"/movements/{movement['id']}",
        json={"category_id": bob_category["id"]},
        headers=alice,
    )
    assert update_foreign.status_code == 422

    own_second = await _create_category(client, alice, "Travel")
    update_own = await client.patch(
        f"/movements/{movement['id']}",
        json={"category_id": own_second["id"]},
        headers=alice,
    )
    assert update_own.status_code == 200
    assert update_own.json()["body"]["category_id"] == own_second["id"]


async def test_soft_delete_hides_the_movement_and_keeps_the_row(
    client, create_user_fixture, auth_headers, db_session
):
    user = await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")
    movement = await _create_movement(client, alice, category["id"])

    response = await client.delete(f"/movements/{movement['id']}", headers=alice)

    assert response.status_code == 200
    assert response.json()["body"] == {"message": "Movement deleted"}

    stored = await db_session.scalar(
        select(Movement).where(Movement.id == UUID(movement["id"]))
    )
    assert stored is not None
    assert stored.user_id == user.id
    assert stored.deleted_at is not None

    listed = await client.get("/movements/", headers=alice)
    assert listed.json()["body"] == []

    second_delete = await client.delete(f"/movements/{movement['id']}", headers=alice)
    update = await client.patch(
        f"/movements/{movement['id']}",
        json={"amount": "2.00"},
        headers=alice,
    )
    unknown = await client.delete(f"/movements/{uuid4()}", headers=alice)

    assert second_delete.status_code == 404
    assert update.status_code == 404
    assert unknown.status_code == 404
    assert second_delete.json() == update.json() == unknown.json()

    count = await db_session.scalar(
        select(func.count(Movement.id)).where(Movement.user_id == user.id)
    )
    assert count == 1


async def test_update_changes_editable_fields(
    client, create_user_fixture, auth_headers, db_session
):
    user = await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    food = await _create_category(client, alice, "Food")
    travel = await _create_category(client, alice, "Travel")
    movement = await _create_movement(
        client,
        alice,
        food["id"],
        movement_type="expense",
        amount="10.00",
        description="Lunch",
    )

    response = await client.patch(
        f"/movements/{movement['id']}",
        json={
            "type": "income",
            "category_id": travel["id"],
            "amount": "5.555",
            "currency": "COP",
            "occurred_at": "2026-05-05",
            "description": "  Refund  ",
        },
        headers=alice,
    )

    assert response.status_code == 200
    body = response.json()["body"]
    assert body["type"] == "income"
    assert body["category_id"] == travel["id"]
    assert body["amount"] == "5.56"
    assert body["occurred_at"] == "2026-05-05"
    assert body["description"] == "Refund"
    assert body["id"] == movement["id"]

    stored = await db_session.scalar(
        select(Movement).where(Movement.id == UUID(movement["id"]))
    )
    assert stored.type is MovementType.INCOME
    assert stored.amount == Decimal("5.56")
    assert stored.occurred_at == date(2026, 5, 5)
    assert stored.description == "Refund"
    assert stored.user_id == user.id


async def test_failed_update_leaves_the_row_unchanged(
    client, create_user_fixture, auth_headers, db_session
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")
    movement = await _create_movement(client, alice, category["id"], amount="10.00")

    response = await client.patch(
        f"/movements/{movement['id']}",
        json={"category_id": category["id"], "amount": "0"},
        headers=alice,
    )

    assert response.status_code == 422
    stored = await db_session.scalar(
        select(Movement).where(Movement.id == UUID(movement["id"]))
    )
    assert stored.amount == Decimal("10.00")
    assert stored.category_id == UUID(category["id"])


async def test_update_cannot_change_server_managed_fields(
    client, create_user_fixture, auth_headers, db_session
):
    user = await create_user_fixture(email="alice@example.com")
    bob_user = await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")
    movement = await _create_movement(client, alice, category["id"])

    forged_id = str(uuid4())
    response = await client.patch(
        f"/movements/{movement['id']}",
        json={
            "id": forged_id,
            "user_id": str(bob_user.id),
            "deleted_at": "2020-01-01T00:00:00Z",
            "created_at": "2020-01-01T00:00:00Z",
            "description": "Edited",
        },
        headers=alice,
    )

    assert response.status_code == 200
    body = response.json()["body"]
    assert body["id"] == movement["id"]
    assert body["created_at"] == movement["created_at"]
    assert body["description"] == "Edited"
    assert "user_id" not in body

    stored = await db_session.scalar(
        select(Movement).where(Movement.id == UUID(movement["id"]))
    )
    assert stored.id == UUID(movement["id"])
    assert stored.user_id == user.id
    assert stored.user_id != bob_user.id
    assert stored.deleted_at is None


async def test_update_rejects_explicit_null_for_required_fields(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")
    movement = await _create_movement(client, alice, category["id"])

    for field in ("type", "category_id", "amount", "currency", "occurred_at"):
        response = await client.patch(
            f"/movements/{movement['id']}",
            json={field: None},
            headers=alice,
        )
        assert response.status_code == 422, field


async def test_description_is_trimmed_bounded_and_clearable(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")

    trimmed = await _create_movement(
        client, alice, category["id"], description="  Coffee  "
    )
    blank = await _create_movement(client, alice, category["id"], description="   ")
    too_long = await client.post(
        "/movements/",
        json={
            "type": "expense",
            "category_id": category["id"],
            "amount": "1.00",
            "description": "a" * 256,
        },
        headers=alice,
    )

    assert trimmed["description"] == "Coffee"
    assert blank["description"] is None
    assert too_long.status_code == 422

    cleared = await client.patch(
        f"/movements/{trimmed['id']}",
        json={"description": ""},
        headers=alice,
    )
    assert cleared.status_code == 200
    assert cleared.json()["body"]["description"] is None


async def test_invalid_type_and_malformed_uuid_are_422(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")

    invalid_type = await client.post(
        "/movements/",
        json={
            "type": "transfer",
            "category_id": category["id"],
            "amount": "1.00",
        },
        headers=alice,
    )
    malformed_patch = await client.patch(
        "/movements/not-a-uuid",
        json={"amount": "1.00"},
        headers=alice,
    )
    malformed_delete = await client.delete("/movements/not-a-uuid", headers=alice)

    assert invalid_type.status_code == 422
    assert malformed_patch.status_code == 422
    assert malformed_delete.status_code == 422


async def test_update_to_foreign_or_unknown_category_returns_422(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")

    alice_category = await _create_category(client, alice, "Food")
    bob_category = await _create_category(client, bob, "Food")
    movement = await _create_movement(client, alice, alice_category["id"])

    foreign = await client.patch(
        f"/movements/{movement['id']}",
        json={"category_id": bob_category["id"]},
        headers=alice,
    )
    unknown = await client.patch(
        f"/movements/{movement['id']}",
        json={"category_id": str(uuid4())},
        headers=alice,
    )

    assert foreign.status_code == 422
    assert unknown.status_code == 422
    assert foreign.json() == unknown.json()


async def test_deleted_movement_is_not_listed_after_other_movements_exist(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")

    kept = await _create_movement(
        client, alice, category["id"], occurred_at="2026-01-01"
    )
    deleted = await _create_movement(
        client, alice, category["id"], occurred_at="2026-02-01"
    )
    await client.delete(f"/movements/{deleted['id']}", headers=alice)

    listed = await client.get("/movements/", headers=alice)

    assert [item["id"] for item in listed.json()["body"]] == [kept["id"]]


async def test_created_at_is_a_record_timestamp_not_the_event_date(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")
    category = await _create_category(client, alice, "Food")

    body = await _create_movement(
        client, alice, category["id"], occurred_at="2020-01-01"
    )

    created_at = datetime.fromisoformat(body["created_at"])
    assert created_at.tzinfo is not None
    assert created_at.astimezone(UTC) > datetime.now(UTC) - timedelta(days=1)
    assert body["occurred_at"] == "2020-01-01"


async def test_list_filters_are_optional_and_scoped(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")
    food = (await _create_category(client, alice, "Food"))["id"]
    pay = (await _create_category(client, alice, "Pay"))["id"]
    bank = (
        await client.post(
            "/accounts/",
            json={"name": "Bank", "opening_balance": "0.00"},
            headers=alice,
        )
    ).json()["body"]["id"]
    cash = await _default_account_id(client, alice)

    lunch = await _create_movement(
        client, alice, food, occurred_at="2026-11-30"
    )
    salary = await _create_movement(
        client, alice, pay, movement_type="income", occurred_at="2026-12-01"
    )
    moved = (
        await client.post(
            "/movements/",
            json={
                "type": "transfer",
                "account_id": cash,
                "transfer_account_id": bank,
                "amount": "5.00",
                "occurred_at": "2026-12-31",
            },
            headers=alice,
        )
    ).json()["body"]

    async def ids(headers, **params):
        response = await client.get(
            "/movements/", params=params, headers=headers
        )
        assert response.status_code == 200, response.text
        return [item["id"] for item in response.json()["body"]]

    everything = [moved["id"], salary["id"], lunch["id"]]
    assert await ids(alice) == everything
    assert await ids(alice, date_from="2026-12-01") == everything[:2]
    assert await ids(alice, date_to="2026-12-01") == everything[1:]
    assert await ids(alice, type="income") == [salary["id"]]
    assert await ids(alice, category_id=food) == [lunch["id"]]
    # A transfer matches from both sides.
    assert await ids(alice, account_id=bank) == [moved["id"]]
    assert await ids(alice, account_id=cash) == everything
    assert await ids(alice, type="expense", date_from="2026-12-01") == []
    # Someone else's identifiers reveal nothing.
    assert await ids(bob, category_id=food) == []
    assert await ids(bob, account_id=cash) == []
    assert await ids(alice, category_id=str(uuid4())) == []

    inverted = await client.get(
        "/movements/",
        params={"date_from": "2026-12-02", "date_to": "2026-12-01"},
        headers=alice,
    )
    assert inverted.status_code == 422
    unknown_type = await client.get(
        "/movements/", params={"type": "gift"}, headers=alice
    )
    assert unknown_type.status_code == 422
