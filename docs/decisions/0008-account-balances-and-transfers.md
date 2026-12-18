# ADR-0008: Account balances, balance history and transfers between own accounts

- **Status:** Accepted
- **Date:** 2026-12-17
- **Deciders:** Project owner
- **Relates to:** ADR-0002, ADR-0007, B5, B5.1

## Context

B5 added owner-scoped accounts (`id`, `user_id`, `name`, `is_default`) and
linked movements to them, but accounts expose no balance. ADR-0007 explicitly
deferred opening balances, balance calculation and transfers between the
user's own accounts. Without those, a user cannot answer "how much money do I
have in this account", and the only way to record moving money between
accounts is a fake expense plus a fake income, which inflates monthly income
and expense totals.

The product owner wants each account to have an opening balance that updates
automatically as movements are recorded, and a balance history over time so
the prior balance can be reviewed. Editing a movement's amount is not
auditable today; that is a separate concern and is not part of this decision.

## Decision

1. **Opening balance**
   - Add `accounts.opening_balance NUMERIC(14,2) NOT NULL DEFAULT 0`.
   - It may be negative (overdraft/credit card) and is bounded by the
     `NUMERIC(14,2)` range. Default `Efectivo` starts at `0`.
   - It is editable through `PATCH /accounts/{id}` together with `name`.
     Editing it shifts every derived balance and history point retroactively.
   - Opening-balance edits are **not** audited in this decision.

2. **Balance is derived, never stored**
   - For account `A`:
     `opening_balance + SUM(income) − SUM(expense) + SUM(transfers in) − SUM(transfers out)`,
     over non-deleted movements.
   - `GET /accounts/` returns `balance` per account as an exact decimal string,
     following the money serialization rules of ADR-0002.
   - No stored `balance` column and no scheduled recalculation.

3. **Balance history is derived**
   - `GET /accounts/{id}/balance-history?date_from=&date_to=` returns the
     closing balance per calendar month (`YYYY-MM`), using the same period
     convention as the B4 summary, plus the balance as of `date_to` (the
     current balance when omitted).
   - History is computed from movements; no snapshot table is introduced.
   - Soft-deleted movements are excluded from both balance and history.

4. **Transfers between the user's own accounts**
   - Add `transfer` as a third `MovementType`.
   - A transfer is a **single** movement row: `account_id` is the source,
     `transfer_account_id` is the destination, `amount` is positive, and
     `category_id` is `NULL`. One row, not a paired expense plus income.
   - Both accounts must belong to the authenticated owner; source and
     destination must differ. Ownership is enforced in the service and backed
     by a composite FK `(transfer_account_id, user_id)` to `accounts(id, user_id)`
     with `ON DELETE RESTRICT`.
   - Transfers are **excluded** from income/expense totals, category totals,
     the dashboard and future budgets. Their net effect on the owner's total
     money is zero.
   - `category_id` becomes nullable, but only transfers may leave it null.
     Shape is enforced by CHECK constraints:
     `transfer` ⇒ `transfer_account_id NOT NULL AND category_id IS NULL`;
     `income`/`expense` ⇒ `transfer_account_id IS NULL AND category_id NOT NULL`.
   - Transfers are created, edited (amount, both accounts, date, description)
     and soft-deleted like other movements. A movement's `type` cannot be
     changed to or from `transfer`; income/expense remain interchangeable as
     today.
   - An ATM withdrawal is a transfer from the bank account to `Efectivo`. A
     withdrawal fee, if any, is a separate `expense` on the source account.
     Payments to other people remain ordinary expenses with their purpose
     category (ADR-0007).

5. **Account management**
   - Rename and opening-balance edit via `PATCH /accounts/{id}`, with the
     existing `(user_id, name)` uniqueness mapped to `409`.
   - `DELETE /accounts/{id}` returns `409` when any movement references the
     account as source or destination, including soft-deleted movements
     (audit references are preserved, consistent with categories).
   - The default `Efectivo` account cannot be deleted.
   - All account operations stay owner-scoped; only COP is supported
     (ADR-0002).

6. **Out of scope**
   - Audit trail of movement or opening-balance edits (separate decision).
   - Stored balance snapshots.
   - Transfers to third parties, internal transfer fees as part of the
     transfer, and multi-currency.
   - Budgets and recurring movements (B6) were an open decision here; they are
     now defined by [ADR-0009](0009-budgets-and-recurring-transactions.md).

## Alternatives considered

- **Store `accounts.balance` and update it on every write:** rejected; it can
  drift from the ledger and needs repair jobs. Derived balance is the single
  source of truth.
- **Model a transfer as an `expense` plus an `income`:** rejected; it inflates
  income/expense totals, the dashboard and budgets with money that never left
  the owner.
- **Use a reserved `Transferencia` category:** rejected in ADR-0007 and again
  here; it hides the real purpose in category summaries and forces a fake
  direction.
- **Model the opening balance as a movement:** rejected for now; it would need
  an extra type or a virtual external account to stay out of summaries, while a
  column is simpler and sufficient for a personal ledger.
- **Persist monthly snapshots for history:** rejected; the series is cheap to
  derive and snapshots add invalidation rules for edits and soft deletes.
- **Full edit audit now:** deferred; it applies to every financial write, not
  only accounts, and would double the scope.

## Consequences

- A migration adds `accounts.opening_balance`, makes
  `movements.category_id` nullable, adds `movements.transfer_account_id`, the
  composite FK, and the shape CHECK constraints. Existing rows are unaffected
  (all are income/expense with a category).
- PostgreSQL enum `movementtype` gains `transfer`. Adding a value is simple;
  the downgrade must recreate the type because enum values cannot be removed
  in place. Review and test both directions.
- Summary queries must explicitly ignore `transfer` in totals, category
  breakdowns and periods; a test must prove transfers do not change the
  dashboard numbers.
- Category deletion rules are unchanged: transfers carry no category.
- The frontend needs an `/accounts` section (list with balance, create with
  opening balance, rename, edit opening balance, delete with `409` handling,
  monthly history) and a `Transferencia` option in the movements form that
  hides the category and asks for the destination account.
- Future budgets must exclude transfers by construction; record that when B6
  is designed.

## Implementation status

Accepted 2026-12-17. Persistence (step 1), backend services/API (step 2) and
frontend (step 3) are implemented: migration `9b2e4d7a1c63`, updated
models/schemas, derived account balance and monthly history routes, account
`PATCH`/`DELETE`, transfer validation, and explicit transfer exclusion from
summaries; `/accounts` lists/creates/edits/deletes accounts and shows monthly
history (from `by_period`, never recalculated client-side); `/movements` adds
`Transferencia`/`transfer` with source/destination accounts and no category,
keeps transfer type immutable on edit, and shows transfers without category;
same-origin Route Handlers `POST /api/accounts` and `PATCH`/`DELETE
/api/accounts/[id]` validate Origin, session cookie, UUIDs and bodies, map
401/403/404/409/422/timeout/network errors and never return the token.
Frontend lint, tests (173) and build pass. E2E verification against the real
backend using an isolated/disposable database migrated to `9b2e4d7a1c63`
passed in Chrome headless on 2026-12-18 (closure gate), covering accounts,
balances, monthly history, default/in-use 409s, transfer create/edit and
unchanged dashboard totals; the disposable database was removed afterwards.
BE-ACC-02 and FE-09 are closed; B5.1 is complete.
