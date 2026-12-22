# ADR-0009: Monthly category budgets and monthly recurring movements

- **Status:** Accepted
- **Date:** 2026-12-18
- **Deciders:** Project owner
- **Relates to:** ADR-0001, ADR-0002, ADR-0008, B4, B6

## Context

The ledger records owner-scoped income, expense and transfer movements with
categories, accounts and derived summaries (B4/B5.1). There is no way to set
spending limits or automate repeatable movements such as salary, rent or
subscriptions.

B6's roadmap scope is the backend domain contract, services/routes and tests;
the UI for budgets and recurring movements is a later phase. The current
application is a local API with no background worker or scheduler, and
ADR-0008 requires that budgets exclude transfers by construction.

## Decision

1. **Shared financial rules**
   - Budgets and recurring templates are owner-scoped like every other
     financial record. Client-supplied owner identifiers are never trusted.
   - Amounts follow ADR-0002: positive `NUMERIC(14,2)` stored as `Decimal`,
     rounded `ROUND_HALF_UP` at the service boundary, bounded by the numeric
     range, and only COP is supported for now.
   - Responses serialize money as exact decimal strings, never floats.

2. **Budgets: explicit monthly category limits**
   - A budget belongs to one owner, one category and one calendar month
     (`YYYY-MM`); its amount is greater than zero. The same category can have
     different budgets in different months, and a month's budget does not
     carry over or roll into another month.
   - Uniqueness is `(user_id, category_id, period)`.
   - Spending and remaining amount are **derived, never stored**, for the
     selected category/period:
     `spent = SUM(amount)` of that owner's non-deleted `expense` movements in
     that category whose `occurred_at` falls in the month;
     `remaining = amount - spent` (it may be negative).
   - Income movements, transfers (including transfers between the owner's own
     accounts) and soft-deleted movements never count toward a budget.
   - There are no alerts, notifications, hard blocks on recording movements or
     automatic carry-over in this version.
   - Budgets are planning configuration rather than financial history:
     deleting an otherwise allowed category also removes its budgets
     (`ON DELETE CASCADE`). Categories referenced by any movement (including
     soft-deleted movements) remain undeletable per ADR-0001/ADR-0002.

3. **Recurring movements: monthly templates and explicit materialization**
   - A recurring template defines one recurring owner-scoped `income` or
     `expense` movement: category, account, amount, optional description,
     start date, optional end date. `transfer` templates are not supported.
   - The only supported frequency in this version is **monthly**. The
     occurrence day is anchored to `start_date` and clamped to the last day of
     shorter months (for example, the 31st becomes the 28th/29th in February
     and the 30th in shorter months). Weekly, biweekly, yearly and arbitrary
     intervals are deferred.
   - Schedule identity (`start_date`/day anchor) is immutable after creation;
     changing the schedule means deactivating the template and creating a new
     one. Editing amount, category, account, description or end date affects
     only occurrences that have not been materialized yet. Already generated
     movements are ordinary ledger rows and are not rewritten or deleted by
     later template edits or deletion.
   - Materialization is an **explicit authenticated action** (an owner-scoped
     endpoint such as `POST /recurring-movements/generate`), not a side effect
     of GET requests and not a background worker. It processes the caller's
     active templates and creates every missing scheduled occurrence from
     `start_date` through `min(end_date, today)` (server local date), never
     future occurrences.
   - Each generated occurrence becomes a normal movement with
     `occurred_at = scheduled_date`, the template's type/category/account/
     amount/COP/description, and a reference to the template. The scheduled
     occurrence date is stored separately from the movement's `occurred_at`
     and remains the idempotency key if the user later edits or soft-deletes
     the movement.
   - Idempotency is enforced by a unique constraint on
     `(recurring_movement_id, scheduled_occurrence_date)` in addition to a
     single transaction per generation request. Re-running generation, or two
     concurrent requests, must never create a duplicate occurrence. A
     soft-deleted generated movement still counts as materialized and is not
     recreated.
   - Deactivating (soft-deleting) a template stops future materialization.
     Templates with generated movements keep their reference for audit and are
     not hard-deleted; generated movements are never removed automatically.
   - Deleting a category or account remains blocked with `409` while referenced
     by a movement or an active recurring template; a deactivated template does
     not prevent deleting an otherwise unused category/account only if no
     generated movement references it. Generated movements keep the existing
     category/account deletion rules.

4. **API and frontend scope**
   - B6 implements owner-scoped services/routes for budget CRUD and derived
     period progress, and for recurring template CRUD/deactivation plus the
     explicit generation action. Missing/foreign resources return the existing
     `404` convention; invalid shapes, non-owned references and invalid dates
     or amounts return `422`.
   - Budget progress and recurring generation are derived/transactional domain
     operations backed by the ledger; there is no stored balance/spent cache.
   - Budget and recurring UI (including dashboard integration) is out of scope
     for B6 and belongs to a later frontend phase. When added, it must display
     backend-derived values and use the same-origin BFF mutation pattern.

5. **Out of scope**
   - Weekly/biweekly/yearly frequencies, arbitrary intervals, reminders or
     notifications.
   - Budget rollover, bucket transfers, shared budgets, alerts or blocking
     expenses.
   - Recurring transfers, changing a movement's type to/from a template-driven
     shape beyond existing rules, and multi-currency.
   - Editing audit trail (still a separate decision per ADR-0008).

## Alternatives considered

- **One persistent limit per category:** simpler, but editing it changes the
  comparison of every past month and loses budget history. Rejected in favor
  of explicit per-month rows.
- **Storing spent/remaining on budgets:** rejected; derived values cannot drift
  from the ledger and match the account-balance approach in ADR-0008.
- **Generating occurrences automatically on GET or with a worker/cron:**
  rejected because GET would have hidden writes and a worker adds infrastructure
  the local app does not have. An explicit idempotent action is deterministic
  and testable.
- **Multiple frequencies initially:** rejected to keep calendar and
  idempotency edge cases small; monthly covers the main personal-finance cases.
- **Materializing a fake category or paired expense/income for transfers:**
  rejected; repeats exclude transfers and never introduce synthetic ledger
  categories.
- **Budget and recurring UI in B6:** deferred to keep B6 small and
  backend-verifiable, as stated in the roadmap.

## Consequences

- A new Alembic revision will add `budgets`, `recurring_movements`, and the
  movement columns linking a generated movement to its template and scheduled
  occurrence date, with owner-scoped composite foreign keys, shape/range
  CHECKs, uniqueness/indexes and reviewed downgrade behavior. Existing
  movements need no backfill (new columns are nullable).
- Services and tests must cover cross-owner isolation, exact money/rounding,
  category/period validation, exclusion of transfers/income/soft-deleted rows
  from budget progress, month-end clamping (including leap years), end-date
  cutoffs, repeated/concurrent generation idempotency, template edit/delete
  behavior and generated-movement edit/soft-delete behavior.
- Future frontend work can show budget progress and a recurring "generate due"
  action using the same BFF/auth/error patterns; no frontend totals are
  calculated locally.
- Accepting this ADR did not by itself claim the migration, services/routes or
  tests existed; they were implemented and verified afterwards (see
  Implementation status).

## Implementation status

Accepted 2026-12-18. B6 backend/API, migration and tests implemented and
verified on 2026-12-18:

- Migration `c4a8e2f19b70_add_budgets_and_recurring_movements` adds `budgets`,
  `recurring_movements`, the `movements.recurring_movement_id` /
  `scheduled_occurrence_date` columns with composite owner FK, shape CHECK and
  unique occurrence constraint, plus `uq_categories_id_user_id`; upgrade and
  guarded downgrade are covered in `backend/tests/test_migrations.py`.
- `GET/POST/GET/{id}/PATCH/{id}/DELETE /budgets` derive `spent`/`remaining`
  from active expense movements in the category/month; duplicates return 409,
  foreign/unknown categories and invalid shapes return 422, and budgets cascade
  when an otherwise unused category is deleted.
- `GET/POST/GET/{id}/PATCH/{id}/DELETE /recurring-movements` manage monthly
  income/expense templates (schedule/type immutable; deactivation is a soft
  delete when generated movements exist), and
  `POST /recurring-movements/generate` materializes due occurrences through
  `min(end_date, today)` with month-end clamping and concurrency-safe
  idempotency via `ON CONFLICT DO NOTHING`. Active templates block category or
  account deletion with 409; generated movements stay materialized after edit
  or soft-delete and are never removed automatically.
- Backend suite: 130 tests passing and Ruff clean.

Frontend UI phase implemented 2026-12-22:

- `/budgets` lists/creates/edits/deletes owner-scoped monthly category budgets
  via same-origin Route Handlers (`POST /api/budgets`,
  `PATCH`/`DELETE /api/budgets/[id]`), displays backend-derived
  `spent`/`remaining`/`currency` without local recalculation, validates month
  and exact decimal amounts, and confirms deletion in two steps.
- `/recurring-movements` manages monthly income/expense templates via
  `POST /api/recurring-movements` and `PATCH`/`DELETE /api/recurring-movements/[id]`
  (immutable `type`/`start_date` omitted on PATCH), confirms deactivation, and
  triggers generation only through an explicit button calling
  `POST /api/recurring-movements/generate` and reporting `generated_count`.
- `/` shows the selected month's budgets from backend values with isolated error
  handling; `AppNav` links both new routes.
- Frontend verification: 244 tests, lint and build passing. Manual/E2E browser
  verification against a real backend remains pending.
