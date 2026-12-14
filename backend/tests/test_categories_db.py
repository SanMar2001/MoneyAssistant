from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import select, text

from backend.models.account import Account
from backend.models.movement import Movement, MovementType


async def _create_category(client, headers, name):
    response = await client.post(
        "/categories/",
        json={"name": name},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["body"]


async def _insert_movement(
    db_session,
    *,
    user_id,
    category_id,
    movement_type,
    amount,
    deleted_at=None,
):
    account_id = await db_session.scalar(
        select(Account.id).where(Account.user_id == user_id, Account.is_default.is_(True))
    )
    db_session.add(
        Movement(
            user_id=user_id,
            category_id=category_id,
            account_id=account_id,
            type=MovementType(movement_type),
            amount=amount,
            currency="COP",
            occurred_at=datetime.now(UTC).date(),
            deleted_at=deleted_at,
        )
    )
    await db_session.commit()


async def test_categories_are_scoped_to_the_actor(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")

    alice_category = await _create_category(client, alice, "Food")
    bob_category = await _create_category(client, bob, "Transport")

    alice_list = await client.get("/categories/", headers=alice)
    bob_list = await client.get("/categories/", headers=bob)

    assert alice_list.status_code == 200
    assert bob_list.status_code == 200
    assert [item["id"] for item in alice_list.json()["body"]] == [
        alice_category["id"]
    ]
    assert [item["id"] for item in bob_list.json()["body"]] == [
        bob_category["id"]
    ]
    assert "user_id" not in alice_list.text


async def test_admin_is_scoped_to_own_categories(
    client, create_admin_fixture, create_user_fixture, auth_headers
):
    await create_admin_fixture(email="admin@example.com")
    await create_user_fixture(email="user@example.com")
    admin = await auth_headers("admin@example.com")
    user = await auth_headers("user@example.com")

    admin_category = await _create_category(client, admin, "Admin only")
    await _create_category(client, user, "User only")

    admin_list = await client.get("/categories/", headers=admin)

    assert admin_list.status_code == 200
    assert [item["id"] for item in admin_list.json()["body"]] == [
        admin_category["id"]
    ]


async def test_category_routes_require_authentication(client):
    missing_id = uuid4()

    get_response = await client.get("/categories/")
    post_response = await client.post("/categories/", json={"name": "Food"})
    patch_response = await client.patch(
        f"/categories/{missing_id}", json={"name": "Food"}
    )
    delete_response = await client.delete(f"/categories/{missing_id}")

    assert get_response.status_code == 401
    assert post_response.status_code == 401
    assert patch_response.status_code == 401
    assert delete_response.status_code == 401


async def test_duplicate_name_is_confined_to_the_owner(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")

    await _create_category(client, alice, "Food")

    duplicate = await client.post(
        "/categories/", json={"name": "Food"}, headers=alice
    )
    other_user = await client.post(
        "/categories/", json={"name": "Food"}, headers=bob
    )
    recovery = await client.post(
        "/categories/", json={"name": "Travel"}, headers=alice
    )

    assert duplicate.status_code == 409
    assert duplicate.json()["status"] == 409
    assert other_user.status_code == 201
    # The failed insert must roll back cleanly and leave the session usable.
    assert recovery.status_code == 201


async def test_update_category_name(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")

    category = await _create_category(client, alice, "Food")

    response = await client.patch(
        f"/categories/{category['id']}",
        json={"name": "Groceries"},
        headers=alice,
    )

    assert response.status_code == 200
    assert response.json()["body"]["name"] == "Groceries"


async def test_update_to_current_name_is_idempotent(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")

    category = await _create_category(client, alice, "Food")

    response = await client.patch(
        f"/categories/{category['id']}",
        json={"name": "Food"},
        headers=alice,
    )

    assert response.status_code == 200
    assert response.json()["body"]["name"] == "Food"


async def test_update_to_existing_name_returns_409(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")

    await _create_category(client, alice, "Food")
    second = await _create_category(client, alice, "Travel")

    response = await client.patch(
        f"/categories/{second['id']}",
        json={"name": "Food"},
        headers=alice,
    )

    assert response.status_code == 409


async def test_update_other_users_category_returns_404(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")

    alice_category = await _create_category(client, alice, "Food")

    response = await client.patch(
        f"/categories/{alice_category['id']}",
        json={"name": "Hijacked"},
        headers=bob,
    )

    assert response.status_code == 404


async def test_unknown_category_matches_foreign_404(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")

    alice_category = await _create_category(client, alice, "Food")

    foreign = await client.patch(
        f"/categories/{alice_category['id']}",
        json={"name": "Hijacked"},
        headers=bob,
    )
    unknown = await client.patch(
        f"/categories/{uuid4()}",
        json={"name": "Hijacked"},
        headers=bob,
    )

    assert foreign.status_code == 404
    assert unknown.status_code == 404
    assert foreign.json() == unknown.json()


async def test_delete_empty_category_removes_it_from_list(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")

    category = await _create_category(client, alice, "Food")

    response = await client.delete(
        f"/categories/{category['id']}", headers=alice
    )
    remaining = await client.get("/categories/", headers=alice)

    assert response.status_code == 200
    assert remaining.status_code == 200
    assert remaining.json()["body"] == []


async def test_delete_other_users_category_returns_404(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    await create_user_fixture(email="bob@example.com")
    alice = await auth_headers("alice@example.com")
    bob = await auth_headers("bob@example.com")

    alice_category = await _create_category(client, alice, "Food")

    response = await client.delete(
        f"/categories/{alice_category['id']}", headers=bob
    )

    assert response.status_code == 404
    still_there = await client.get("/categories/", headers=alice)
    assert [item["id"] for item in still_there.json()["body"]] == [
        alice_category["id"]
    ]


async def test_delete_category_with_active_movement_returns_409(
    client, create_user_fixture, auth_headers, db_session
):
    user = await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")

    category = await _create_category(client, alice, "Food")

    await _insert_movement(
        db_session,
        user_id=user.id,
        category_id=UUID(category["id"]),
        movement_type="expense",
        amount=Decimal("12.34"),
    )

    response = await client.delete(
        f"/categories/{category['id']}", headers=alice
    )

    assert response.status_code == 409
    assert response.json()["status"] == 409


async def test_soft_deleted_movement_still_blocks_category_delete(
    client, create_user_fixture, auth_headers, db_session
):
    user = await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")

    category = await _create_category(client, alice, "Food")

    await _insert_movement(
        db_session,
        user_id=user.id,
        category_id=UUID(category["id"]),
        movement_type="income",
        amount=Decimal("100.00"),
        deleted_at=datetime.now(UTC),
    )

    response = await client.delete(
        f"/categories/{category['id']}", headers=alice
    )

    assert response.status_code == 409


async def test_category_name_validation(
    client, create_user_fixture, auth_headers
):
    await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")

    blank = await client.post(
        "/categories/", json={"name": "   "}, headers=alice
    )
    empty = await client.post("/categories/", json={"name": ""}, headers=alice)
    too_long = await client.post(
        "/categories/", json={"name": "a" * 101}, headers=alice
    )
    trimmed = await client.post(
        "/categories/", json={"name": "  Food  "}, headers=alice
    )

    assert blank.status_code == 422
    assert empty.status_code == 422
    assert too_long.status_code == 422
    assert trimmed.status_code == 201
    assert trimmed.json()["body"]["name"] == "Food"


async def test_movement_orm_roundtrip_matches_postgres_enum(
    client, create_user_fixture, auth_headers, db_session
):
    user = await create_user_fixture(email="alice@example.com")
    alice = await auth_headers("alice@example.com")

    category = await _create_category(client, alice, "Food")

    await _insert_movement(
        db_session,
        user_id=user.id,
        category_id=UUID(category["id"]),
        movement_type="expense",
        amount=Decimal("12.34"),
    )

    result = await db_session.execute(
        select(Movement).where(Movement.category_id == UUID(category["id"]))
    )
    movement = result.scalar_one()

    assert movement.type is MovementType.EXPENSE
    assert movement.amount == Decimal("12.34")


async def test_category_fk_delete_rule_is_restrict(db_session):
    result = await db_session.execute(
        text(
            "SELECT confdeltype FROM pg_constraint "
            "WHERE conname = 'fk_movements_category_id_categories'"
        )
    )

    assert result.scalar_one() in ("r", b"r")
