# ADR-0001: Movement ownership and category semantics

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** Project owner

## Context

`Category` was global and `Movement` had no owner, which contradicts the
existing multi-user auth model (roles `admin`/`user`). Before building any
ledger API, ownership must be explicit so financial data can be isolated per
user.

## Decision

1. **Every `Movement` belongs to exactly one user.**
   - Schema: `movement.user_id UUID NOT NULL`, FK to `users.id`.
   - All reads/writes are filtered by the authenticated user; never trust a
     `user_id` coming from the client.
2. **Categories are user-owned.**
   - Schema: `category.user_id UUID NOT NULL`, FK to `users.id`.
   - Uniqueness: `UNIQUE (user_id, name)` (not global).
   - Global/seeded default categories are deferred; a hybrid model can be
     added later without changing this decision.
3. **A movement's category must belong to the same user** as the movement.
   Enforced in the service layer.
4. **User deletion is administrative and non-destructive.**
   - Only an `admin` may delete/deactivate users.
   - Use the existing `active` flag (deactivate) instead of physically
     deleting a user, so financial history is preserved.
   - Self-deletion is deferred.

## Alternatives considered

- Global shared categories: simpler, but breaks per-user isolation and naming
  collisions.
- No `user_id` on movement (single-user app): contradicts the current auth
  model and would require a costly retrofit.
- Hard-delete users with cascade: loses financial history and auditability.

## Consequences

- Every financial query/endpoint must scope by `current_user.id`.
- Useful indexes: `movement(user_id)`, `category(user_id)`, plus the
  `UNIQUE (user_id, name)` constraint.
- `GET /users/` and `DELETE /users/{user_id}` must be admin-only.
- Referential integrity between movement and category ownership is a
  service-level invariant (not expressible as a simple FK).

## Implementation status

Schema implemented in the ORM models and applied by Alembic revision
`798da5c8dae3`.

Category ownership is implemented end-to-end (B2, 2026-12-11): the service and
routes in `services/category_service.py` / `api/categories.py` always filter by
the authenticated principal's `user_id` (never a client-supplied one), expose no
`user_id`, enforce per-user name uniqueness, and return 404 for foreign/unknown
categories.

Movement ownership is implemented end-to-end (B3, 2026-12-11): the service and
routes in `services/movement_service.py` / `api/movements.py` filter every query
by both movement `id` and the actor's `user_id`, expose no `user_id`, and return
the same 404 for foreign, unknown, and soft-deleted movements. Creating or
updating a movement with a category that is foreign or unknown raises the same
422, so category existence is not leaked.
