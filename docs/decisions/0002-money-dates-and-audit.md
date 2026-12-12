# ADR-0002: Money representation, event dates, and movement audit

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** Project owner

## Context

`Movement.amount` is currently `float`, there is no explicit event date beyond
`created_at`, and there is no policy for deletions. Financial correctness and
auditability require deliberate choices before CRUD/reporting is built.

## Decision

1. **Money representation**
   - Schema: `movement.amount NUMERIC(14, 2) NOT NULL`.
   - Store `amount` **positive**; direction is given by `type`
     (`income`/`expense`). Validate `amount > 0`.
   - Rounding: quantize to 2 decimals (`ROUND_HALF_UP`) at the service
     boundary.
2. **Currency**
   - Schema: `movement.currency CHAR(3) NOT NULL DEFAULT 'COP'` (ISO 4217).
   - The application operates in a **single currency (COP)** for now.
   - The column exists so multi-currency can be introduced later; no FX
     conversion/cross-currency aggregation is defined yet.
3. **Event date vs record date**
   - Add `movement.occurred_at DATE NOT NULL` (financial event date, defaults
     to the current date).
   - Keep `created_at TIMESTAMPTZ NOT NULL` as the record-creation timestamp.
   - Reporting/period filters use `occurred_at`.
4. **Movement deletion is soft**
   - Add `movement.deleted_at TIMESTAMPTZ NULL`.
   - Normal reads exclude `deleted_at IS NOT NULL`; no hard delete is exposed.
5. **Category deletion**
   - A category with any (non-deleted) movements cannot be deleted; reject the
     operation (`FK RESTRICT` on `movement.category_id`).

## Alternatives considered

- `float`/`double precision`: rejected, binary floating point is unsuitable for
  money.
- Signed amounts without `type`: rejected, the existing `type` already encodes
  direction and unsigned amounts are easier to validate.
- Hard delete of movements: rejected, breaks financial auditability.
- Date-only vs full timestamp for `occurred_at`: date-only chosen for a daily
  ledger; can be revisited if intra-day ordering is needed.

## Consequences

- Aggregations must exclude soft-deleted rows and (when multi-currency arrives)
  group by `currency`.
- A follow-up migration converts `amount` from `double precision` to
  `NUMERIC(14, 2)`; because existing rows would need validation, review the
  conversion manually.
- Services must set/validate `occurred_at`, `currency`, and `amount`.
- Indexes to consider: `movement(user_id, occurred_at)`.

## Implementation status

Schema implemented in the ORM models and applied by Alembic revisions
`798da5c8dae3` and `57a9a9ae0a94`.

Category deletion (B2, 2026-12-11): `57a9a9ae0a94` applies `ON DELETE RESTRICT`
on `movements.category_id`; the category service also pre-checks references and
maps the failure to HTTP 409. Because the FK is unconditional, **soft-deleted
movement references also block hard deletion of a category** (the reference is
kept for audit/history).

Movement API (B3, 2026-12-11): `services/movement_service.py` and
`api/movements.py` implement the decision above: `amount` is parsed with
`Decimal`, quantized `ROUND_HALF_UP` to two decimals, and rejected when the
rounded value is ≤ 0 or above `999999999999.99`; only `COP` is accepted until
multi-currency is designed; `occurred_at` defaults to the server's local date
and must be a valid date; reads and mutations exclude soft-deleted rows; delete
sets `deleted_at` and never hard-deletes. Responses expose `amount` as an exact
two-decimal JSON string, never a binary float. No schema change was required for
B3.
