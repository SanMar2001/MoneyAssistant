# MoneyAssistant architecture

**Status:** living document. It separates the tracked implementation from intended design. Revisit decisions as the product resumes development.

> Work log, known defects, and the "done / pending / to validate" checklist live in [status.md](status.md). Keep that file current as implementation changes.

## 1. Product context

MoneyAssistant is intended to be a local-first personal finance application with a conventional UI and an AI assistant for natural-language interaction with a user's financial records.

The design objective is not to delegate financial correctness to the model. The backend remains the authority for authentication, authorization, validation, calculations, persistence, and business rules. The model may interpret requests and select from explicitly exposed tools; the backend decides whether those operations are valid and permitted.

## 2. System snapshot

### Implemented today

```mermaid
flowchart TD
    Client["HTTP client / API docs"]
    UI["Next.js app<br/>frontend/ (shell + auth + categories + movements + accounts/transfers + budgets + recurring + dashboard)"]
    API["FastAPI app<br/>backend/src/backend/main.py"]
    Auth["Auth, user, category, movement, account, budget, recurring & assistant routers"]
    Services["User, category, movement, account, budget, recurring & assistant services"]
    ORM["SQLAlchemy async models"]
    DB[("PostgreSQL")]
    Migrations["Alembic"]

    Client --> API
    UI --> API
    API --> Auth
    Auth --> Services
    Services --> ORM
    ORM --> DB
    Migrations -. schema changes .-> DB
```

### Intended direction (partially implemented)

```mermaid
flowchart TD
    UI["Web frontend<br/>Next.js App Router (shell + auth)"]
    API["FastAPI REST API"]
    AuthZ["Authentication + owner authorization"]
    Domain["Financial domain services"]
    DB[("PostgreSQL")]
    AI["Local OpenAI-compatible inference<br/>(ADR-0010; backend-only)"]
    Agent["Assistant orchestration / tool registry"]
    Tools["Explicit typed tools"]

    UI --> API
    API --> AuthZ --> Domain --> DB
    API --> Agent
    Agent --> AI
    AI --> Agent
    Agent --> Tools
    Tools --> Domain
```

The assistant runs inside the backend orchestration boundary
(`backend/src/backend/ai/` plus `services/assistant_service.py`), not as direct
model calls in CRUD routes or from the browser. ADR-0010 sets the runtime,
allowlist, failure isolation and confirmation policy; B7 backend is implemented
(read-only tools plus persisted single-use pending mutation confirmation), while
the F6 screen (`/assistant`) talks to it only through same-origin Route Handlers.

## 3. Repository structure

```text
MoneyAssistant/
├── README.md
├── AGENTS.md
├── docker-compose.yml
├── frontend/                 # Next.js App Router + TS app (F0–F5/F7 + B5.1/B6 UI)
├── backend/
│   ├── pyproject.toml
│   ├── uv.lock
│   ├── alembic.ini
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/
│   └── src/backend/
│       ├── main.py
│       ├── ai/               # OpenAI-compatible client + typed tool registry
│       ├── api/              # HTTP routers and dependencies
│       ├── core/             # settings, DB, security, roles
│       ├── exceptions/
│       ├── models/           # SQLAlchemy ORM
│       ├── schemas/          # Pydantic contracts
│       └── services/         # application/business operations
└── docs/
    └── architecture.md
```

## 4. Backend layers

### `main.py`

Creates the FastAPI app, registers routers, and currently exposes `/health`. Keep app composition here; avoid business logic.

### `api/`

HTTP boundary:
- Parse/validate request payloads through Pydantic.
- Declare dependencies such as database session and authenticated principal.
- Translate domain/service outcomes into appropriate HTTP status codes.
- Do not embed multi-step business rules or direct model inference here.

Current routers: `auth.py`, `users.py`, `categories.py`, `accounts.py`,
`movements.py`, `budgets.py`, `recurring_movements.py`, `assistant.py`.
Category, account, movement, budget and recurring-template routes (movement
delete is soft; recurring deactivation may soft-delete the template) are scoped
to the authenticated owner. Create/update routes validate request bodies with
Pydantic; ownership and money rules stay in the services. Recurring templates
also expose the explicit `POST /recurring-movements/generate` action.

`POST /assistant/chat` requires authentication and forwards only user/assistant
conversation messages to `assistant_service`; system prompts, tool definitions
and tool results are assembled server-side. It returns `{reply}` and, when the
model proposed a mutation, a `pending_action` with its normalized arguments,
summary and expiry. `POST /assistant/actions/{action_id}/confirm` requires
authentication, loads the owner-bound pending action with a row lock, revalidates
expiry/single-use/domain rules and executes the mutation atomically. Assistant
failures return typed errors (503 unavailable/not configured, 504 timeout, 502
malformed model output or exhausted tool rounds, 404 foreign/unknown action, 409
already confirmed, 410 expired). Besides the per-model-call timeout, the whole
chat turn (model calls and tool queries) is bounded by
`AI_TURN_TIMEOUT_SECONDS`: exceeding it returns 504, rolls the session back and
saves no pending action. The action is persisted only after the turn finishes,
outside that deadline, so a 504 never coexists with a saved action.
The assistant only serves the person's finances: the model refuses anything else
by calling `reject_out_of_scope`, and the backend then returns a fixed Spanish or
English reply without showing any model text. This depends on the model and does
not replace tool authorization (ADR-0010).

### `api/dependencies.py`

Contains bearer-token parsing, current-user resolution, and role-check dependency. Extend authorization carefully; a role check alone is insufficient for personal data—record ownership must also be enforced.

### `core/`

- `config.py`: Pydantic Settings.
- `database.py`: async engine/session factory and request-scoped session dependency.
- `security.py`: password hashing/verification and JWT creation.
- `roles.py`: role enum.

Configuration expects `DATABASE_URL`, `JWT_SECRET_KEY`, `JWT_ALGORITHM`
(allowlist: `HS256`/`HS384`/`HS512`), `JWT_ACCESS_TOKEN_EXPIRE_MINUTES`,
`DB_ECHO` (default `false`), and `CORS_ORIGINS` (JSON array; local dev defaults).
Startup fails if `CORS_ORIGINS` contains `*` (credentials are allowed) or if
`JWT_SECRET_KEY` is shorter than the algorithm's hash (32/48/64 bytes);
configuration errors never print the received values.
Optional assistant settings: `AI_BASE_URL` / `AI_MODEL` (local
OpenAI-compatible runtime; unset ⇒ 503 on `/assistant/chat`),
`AI_TIMEOUT_SECONDS` (per model call, default 60),
`AI_TURN_TIMEOUT_SECONDS` (whole chat turn, default and maximum 120),
`AI_MAX_TOOL_ROUNDS` (default 4) and `AI_PENDING_ACTION_TTL_SECONDS`
(default 600).
Token encode and decode both use `JWT_ALGORITHM`.

### `models/`

SQLAlchemy persistence models and shared declarative `Base`.

Current models:
- `User`
- `Category`
- `Account`
- `Movement`
- `Budget`
- `RecurringMovement`
- `AssistantPendingAction` (owner-bound normalized tool arguments, expiry and
  single-use consumption marker; migration `e5b1d9c3a742`)

Ownership, category scoping, money representation, event dates, and soft-delete
are implemented in the ORM and applied by Alembic revisions `798da5c8dae3` and
`57a9a9ae0a94` (see
[ADR-0001](decisions/0001-movement-ownership-and-categories.md) and
[ADR-0002](decisions/0002-money-dates-and-audit.md)). Category and movement
service-layer ownership, the same-user category invariant, and the
`ON DELETE RESTRICT` FK on `movements.category_id` are implemented (B2/B3).

### `schemas/`

Pydantic request/response shapes. Keep API schemas distinct from ORM entities. Ensure secrets and internal fields (especially password hashes) never appear in response models. `UserCreate` enforces a minimum password strength (8 to 128 characters, not whitespace-only), shared with `PasswordChange`; login does not apply it.

### `services/`

Application/business operations. `user_service.py` handles user creation,
listing, deactivation (never hard delete), and credential authentication.
`category_service.py` handles owner-scoped category create/list/update/delete:
every query filters by the actor's `user_id` (never a client-supplied one),
duplicates surface as a domain error mapped to HTTP 409, and deletion is blocked
when any movement (including soft-deleted) references the category.
`account_service.py` handles owner-scoped account list/create/update/delete and
monthly balance history: `opening_balance` is normalized to `NUMERIC(14,2)` with
`Decimal`/`ROUND_HALF_UP`, `balance` is derived from non-deleted movements
(income adds, expense subtracts, transfers subtract from the source account and
add to the destination), and history groups the same derivation by `YYYY-MM`
with optional inclusive `date_from`/`date_to`. Rename/opening-balance edits
return `409` on duplicate names; deletion rejects the default account and any
account referenced by a movement (including soft-deleted) with `409`.

`movement_service.py` handles owner-scoped movement create/list/update/soft
delete: every query filters both `id` and `user_id`; `amount` is normalized with
`Decimal`/`ROUND_HALF_UP` to `NUMERIC(14,2)` and must be positive and in range;
`currency` is limited to `COP` for now; `occurred_at` defaults to today;
create/update reject a category that is foreign or unknown with the same 422;
reads and aggregations exclude `deleted_at IS NOT NULL`. Transfers are single
rows with `account_id` source and `transfer_account_id` destination (both owned,
distinct, no category); type cannot change to/from `transfer`; `summarize_movements`
explicitly excludes transfers and returns the actor's balance, totals per
category, and monthly totals within an optional inclusive `date_from`/`date_to`
range, summing `NUMERIC` in PostgreSQL and serializing money as decimal strings.
`budget_service.py` handles owner-scoped monthly budgets keyed by category and
`YYYY-MM`: `amount` is normalized with `Decimal`/`ROUND_HALF_UP`, `spent` is
derived from active expense movements in that category/month (income, transfers
and soft-deleted rows excluded), `remaining = amount - spent` may be negative,
duplicates return 409, and category deletion cascades budgets.
`recurring_service.py` handles owner-scoped monthly income/expense templates:
schedule/type are immutable after creation, `start_date` day is clamped to the
last day of shorter months, deactivation soft-deletes templates that already
have generated movements, and `generate_due_movements` materializes missing
occurrences through `min(end_date, today)` using a unique
`(recurring_movement_id, scheduled_occurrence_date)` constraint plus
`ON CONFLICT DO NOTHING` so repeated or concurrent requests never duplicate an
occurrence. Soft-deleted or edited generated movements stay materialized and
are not recreated; active templates block category/account deletion with 409.
`count_due_movements` counts the same missing occurrences without writing.
`assistant_service.py` builds the system context (including the current server
month), runs the bounded model/tool loop against the local OpenAI-compatible
runtime, and keeps the tool allowlist in `ai/tools.py`: read-only
`get_monthly_summary`, `get_categories`, `get_accounts`, `get_budgets` and
`list_movements` call owner-scoped services with Pydantic arguments
(`extra="forbid"`) and serialize exact money/date strings; `create_movement` is a
mutation tool that only validates/canonicalizes arguments and returns a proposed
pending action (no movement write during chat). Pending actions are persisted
only when the chat finishes successfully, bound to the authenticated owner with
`expires_at`. `confirm_action` locks the row, rejects foreign/consumed/expired
actions, marks consumption in the same transaction as the service mutation,
rolls back on domain failure and revalidates ownership through the service.
Unknown tools or invalid arguments become tool errors returned to the model
without executing anything. Keep transaction boundaries and domain validation
explicit.

### `exceptions/`

Domain/application exceptions intended to be translated into HTTP responses. Prefer centralized exception handlers or consistent router translation over returning status codes inside JSON while leaving the actual HTTP status at 200.

## 5. Persistence and migrations

- PostgreSQL is the relational source of truth.
- API database access uses SQLAlchemy async with `asyncpg`.
- Alembic reads model metadata and manages schema migrations.
- Compose maps host `5433` to container `5432`.
- The existing Compose volume is named `personal-manager-postgres-data`; avoid renaming it casually because it can affect local data continuity.

Migration chain currently includes:
1. `4c0939cca21c_create_users_table`
2. `072ae66ec1ce_create_categories_and_movements_tables`
3. `798da5c8dae3_add_ownership_money_dates_audit_to_categories_and_movements`
4. `57a9a9ae0a94_set_category_fk_on_delete_restrict` (FK
   `fk_movements_category_id_categories`, `ON DELETE RESTRICT`; downgrade
   restores the original `movements_category_id_fkey` with default NO ACTION)
5. `a12f54bc8901_add_owner_scoped_accounts` (B5 accounts, default Efectivo
   backfill, movement `account_id` ownership)
6. `9b2e4d7a1c63_add_account_balances_and_transfers` (B5.1 `opening_balance`,
   nullable `category_id`, `transfer_account_id`, composite FK and shape
   CHECKs, PostgreSQL enum `movementtype` gains `transfer`)
7. `c4a8e2f19b70_add_budgets_and_recurring_movements` (B6 `budgets`,
   `recurring_movements`, `movements.recurring_movement_id` and
   `scheduled_occurrence_date` with composite owner FK, shape CHECK and unique
   occurrence constraint, plus `uq_categories_id_user_id`; guarded downgrade
   when budget/recurring data exists)
8. `e5b1d9c3a742_add_assistant_pending_actions` (B7
   `assistant_pending_actions` with owner FK, JSONB object CHECK, owner index
   and guarded downgrade when pending actions exist)
9. `f3a7c1e85d29_add_user_token_version` (ADR-0013 `users.token_version`,
   default 0)
10. `a9d4e7b20c61_add_user_login_lockout` (ADR-0013 amendment: `users.failed_login_attempts`
    and `users.locked_until`)

Do not alter migrations that may already have been applied; create a new revision and inspect it before running.

## 6. Authentication and authorization

Current mechanisms:
- Password hashing through `pwdlib`'s recommended hasher (Argon2 support is installed).
- JWT bearer tokens.
- Current-user dependency loads the user from DB and rejects inactive accounts.
- Role enum includes `admin` and `user`.
- `GET /users/`, `POST /users/`, and `DELETE /users/{user_id}` are ADMIN-only; `/users/me` is for any authenticated user.
- `DELETE /users/{user_id}` deactivates (`active = false`) and never hard-deletes (ADR-0001). The last active admin cannot be deactivated (409); active admin rows are locked during the check (ADR-0013).
- `POST /users/me/password` changes the caller's own password: 200 with a new `TokenResponse`, 400 when the current password is wrong, 422 when the new one breaks the rules.
- `POST /auth/login` returns HTTP 401 for invalid credentials and a typed `TokenResponse` on success.
- JWT encode/decode honor `JWT_ALGORITHM`, restricted to HS256/HS384/HS512. Tokens carry only `sub`, `ver` and `exp`; role is resolved from the database. `ver` must equal `users.token_version` (a token without it counts as 0); changing or resetting a password raises the version, so every earlier token gets 401. Three wrong passwords in a row lock the account for 5 minutes; a locked account gets the same 401 as a wrong password.
- The first admin is created by the CLI `python -m backend.cli.bootstrap_admin`; no HTTP bootstrap endpoint exists. `python -m backend.cli.reset_password` prompts for a new password, reactivates the account and closes its sessions; it has no HTTP equivalent.
- New passwords need 8 to 128 characters and cannot be whitespace-only (user creation, bootstrap, change and reset). Login is unaffected.
- CORS is settings-driven and centralized handlers map known domain errors (e.g. duplicate email → 409).

Category routes (`/categories`) require any authenticated user; admin is not
special and is scoped to its own rows. Missing, foreign, and unknown category IDs
all return 404 so existence is not leaked; duplicate names and categories with
movements return 409.

Account routes (`/accounts`) require any authenticated user and stay
owner-scoped. `GET /accounts/` returns each account's `opening_balance` and
derived `balance`; `POST` accepts an optional `opening_balance`; `PATCH` edits
`name`/`opening_balance` (`404` for missing/foreign, `409` for duplicates);
`DELETE` returns `409` for the default account or any account referenced by a
movement (including soft-deleted) and `404` for missing/foreign;
`GET /accounts/{id}/balance-history` returns closing balance per `YYYY-MM` plus
the balance as of `date_to` (current when omitted) with optional inclusive
`date_from`/`date_to` and `422` for an inverted range.

Movement routes (`/movements`) require any authenticated user; admin is scoped
to its own rows. List/create/update/delete filter by both movement `id` and the
actor's `user_id`; missing, foreign, and soft-deleted movements return the same
404. A movement whose category or account is foreign/unknown (on create or
update) returns 422 without leaking whether the row exists. Deletion sets
`deleted_at` and never removes the row. `transfer` movements require two owned,
distinct accounts (`account_id` source, `transfer_account_id` destination) and
no category; the type cannot be changed to/from `transfer`. `GET /movements/summary`
returns the actor's balance, per-category totals, and monthly totals, optionally
filtered by inclusive `date_from`/`date_to`; soft-deleted movements and
transfers are excluded and an inverted range returns 422.

Budget routes (`/budgets`) require any authenticated user and stay
owner-scoped. `GET /budgets/` and `GET /budgets/{id}` return derived
`spent`/`remaining`/`currency`; the list accepts an optional `period`
(`YYYY-MM`, `422` if invalid); `POST`/`PATCH` validate period, amount and
category ownership (`422`), return `409` on duplicate category/period and `404`
for missing/foreign IDs; `DELETE` removes the budget. Budget rows cascade when
an otherwise unused category is deleted.

Recurring-template routes (`/recurring-movements`) require any authenticated
user and stay owner-scoped. `GET/POST/GET/{id}/PATCH/{id}/DELETE` manage monthly
income/expense templates (`transfer` and invalid schedules/amounts/foreign
references → `422`; missing/foreign/deactivated → `404`); `PATCH` cannot change
`type`/`start_date`. `POST /recurring-movements/generate` explicitly creates
missing due occurrences through `min(end_date, today)` and returns
`generated_count` plus the newly created movements; the read-only
`GET /recurring-movements/due` returns how many it would create (`due_count`).
Generated movements expose
`recurring_movement_id`/`scheduled_occurrence_date` and remain materialized
after edits or soft-deletion. Category/account deletion returns `409` while
referenced by an active template or any movement.

## 7. Financial domain design guardrails

Settled decisions:

- **Ownership & categories:** user-owned movements and categories, enforced per
  user. See [ADR-0001](decisions/0001-movement-ownership-and-categories.md).
- **Money, currency, dates, audit:** `NUMERIC(14,2)`, positive amounts with
  `type`, `currency` defaulting to `COP`, `occurred_at` separate from
  `created_at`, and soft-delete for movements. See
  [ADR-0002](decisions/0002-money-dates-and-audit.md).
- **Category deletion:** `movements.category_id` uses `ON DELETE RESTRICT`;
  deleting a category referenced by any movement (active or soft-deleted) is
  rejected with 409. Soft-deleted movements intentionally still block deletion
  because the reference is part of the audit history.
- **Movement API rules (B3):** amounts are stored positive with direction in
  `type`, quantized `ROUND_HALF_UP` to two decimals and bounded by
  `NUMERIC(14,2)`; only `COP` is accepted because no FX policy exists; the
  default `occurred_at` is the server's local date; reads exclude soft-deleted
  rows; every query is scoped to the authenticated owner.

Accepted decisions:

- **Accounts and movement classification:** [ADR-0007](decisions/0007-accounts-and-movement-classification.md) defines a per-user default Efectivo account, optional bank accounts, and ordinary income/expense movements associated with the account used. B5 implements owner-scoped accounts, provisions Efectivo for new/existing users, backfills legacy movements, and provides account-linked movement CRUD/UI. PostgreSQL migration/API suites pass and the user confirmed the portal flow on 2026-12-14. A payment to another person remains an expense with its purpose category; no third-party account or internal transfer model is included.
- **Account balances and transfers:** [ADR-0008](decisions/0008-account-balances-and-transfers.md) (accepted 2026-12-17) defines an editable opening balance, a derived per-account balance and monthly history, and `transfer` movements between the owner's own accounts that stay out of income/expense summaries. It supersedes ADR-0007's deferral of balances and transfers; phase B5.1 implements it. Persistence, backend services/API and frontend are in place (migration `9b2e4d7a1c63`: `accounts.opening_balance`, nullable `movements.category_id`, `transfer_account_id`, composite FK, shape CHECKs and enum `transfer`; account balance/history/PATCH/DELETE routes; transfer validation and explicit summary exclusion; `/accounts` UI and transfer option in `/movements`). E2E verification passed on 2026-12-18 against a real backend with an isolated/disposable database migrated to `9b2e4d7a1c63`, which was removed afterwards.
- **Monthly dashboard:** [ADR-0006](decisions/0006-dashboard-monthly-summary.md) defines the F5 scope and month navigation over backend summaries.
- **Budgets and recurring movements:** [ADR-0009](decisions/0009-budgets-and-recurring-transactions.md) (accepted 2026-12-18) defines explicit monthly category budgets with derived `spent`/`remaining` (transfers excluded) and monthly income/expense recurring templates with explicit, idempotent materialization keyed by template plus scheduled occurrence date. Migration `c4a8e2f19b70`, models/services/routes and PostgreSQL tests are in place; frontend `/budgets`, `/recurring-movements` and the selected-month dashboard budget panel were implemented on 2026-12-22 with same-origin Route Handlers and automated RTL/Route Handler tests (manual E2E pending).

Still open:

- **Backup/export and privacy boundaries** (see below and status.md).

Avoid prematurely adding complex abstractions, but do not let a simplistic schema silently constrain correctness.

## 8. AI integration boundary

[ADR-0010](decisions/0010-ai-assistant-boundary-and-local-runtime.md)
(accepted 2026-12-22) fixes the runtime and orchestration boundary. B7 backend is
implemented and covered by mocked tests; the full B7 flow was E2E-verified over
HTTP against the real local runtime with a disposable isolated database; the F6
UI is implemented (see the frontend section).

- Runtime: a local OpenAI-compatible HTTP server configured only in the backend
  through `AI_BASE_URL`, `AI_MODEL`, `AI_TIMEOUT_SECONDS`,
  `AI_TURN_TIMEOUT_SECONDS`, `AI_MAX_TOOL_ROUNDS` and `AI_PENDING_ACTION_TTL_SECONDS` (for example Atomic
  Chat/llama.cpp with Qwen 3.5). The browser never calls the model; `httpx` is
  the existing client dependency.
- Flow: an authenticated `POST /assistant/chat` supplies prior user/assistant
  messages; the backend injects the system context (current server date/month),
  calls the model, validates tool arguments with typed Pydantic schemas backed
  by services, executes read-only tools as the authenticated owner, feeds results
  back to the model within a bounded number of rounds, and returns the final
  reply plus an optional pending action. Mutations only flow through a separate
  explicit confirmation.
- Tools: explicit allowlist registry in `backend/src/backend/ai/tools.py`:
  read-only `get_monthly_summary`, `get_categories`, `get_accounts`,
  `get_budgets`, `list_movements` and mutation `create_movement` (proposal only), plus `reject_out_of_scope`, which reads nothing and ends the turn
  with the fixed refusal.
  Money is returned as exact decimal strings. The model never receives
  credentials, never runs SQL/shell/arbitrary code, and unvalidated arguments or
  unknown tools are rejected without execution.
- Mutations: `create_movement` builds a normalized pending action persisted in
  `assistant_pending_actions` (owner-bound, expiring, single-use) only after the
  chat turn succeeds; `POST /assistant/actions/{id}/confirm` requires auth,
  locks the row, rejects foreign/expired/consumed actions, and executes the
  existing service inside the same transaction as the consumption marker so
  replays cannot duplicate writes and domain failures roll back.
- Failure isolation: runtime unavailability/HTTP errors → 503, model-call or
  whole-turn timeout → 504,
  malformed model/tool output or exhausted tool rounds → 502; no domain writes
  occur during failed assistant calls. Prompt injection, hallucinated tools and
  invalid arguments are treated as normal failure modes.

The model must not:
- Receive database credentials.
- execute arbitrary SQL;
- bypass service validation or ownership filters;
- decide authorization;
- fabricate balances or transaction results;
- perform a mutation solely because prompt text says it is authorized.

## 9. Frontend

`frontend/` is a Next.js App Router + TypeScript app. The stack is recorded in
[ADR-0003](decisions/0003-frontend-stack.md):

- Next.js App Router with `src/`, TypeScript, npm + `package-lock.json`.
- Tailwind CSS (defaults), ESLint (Next config).
- Vitest + React Testing Library + jsdom; `npm test` runs non-watch.
- Data fetching: native `fetch` / Server Components.
- No component library, state library, or E2E framework yet.
- `cacheComponents`/`partialPrefetching` were disabled in F1 to avoid
  prerender/caching semantics that no current route needs (KI-FE-003).

Auth/token storage follows [ADR-0004](decisions/0004-frontend-auth-and-token-storage.md)
and is implemented in F1:

- The browser talks only to Next.js; the backend URL is the server-only
  `API_BASE_URL` env var (`frontend/.env.example`).
- `src/lib/api/client.ts` is a `server-only`, typed client for `/auth/login`,
  `/users/me`, `/categories`, `/accounts` (balances, updates, deletes and
  monthly history), `/movements` (including transfers), `/budgets` and
  `/recurring-movements` (templates and explicit generation). It maps 401/403 to
  distinct typed errors, preserves backend error detail for conflict mapping,
  and reports timeout/network failures explicitly. Calls time out after 10 s,
  except `sendAssistantMessage` (130 s, above the backend turn limit).
- `src/lib/auth/session.ts` sets/clears the `ma_access_token` `httpOnly`,
  `SameSite=Lax`, `Path=/` session cookie (no `maxAge`; `Secure` in production).
- `POST /api/session` validates `Origin`, forwards credentials, sets the cookie
  and returns `{ok:true}` only; `DELETE /api/session` validates `Origin` and
  clears the cookie.
- `/` is the private dashboard route: it reads the cookie server-side and
  loads owner-scoped monthly summaries. A backend 401 redirects through
  `GET /api/session/expired` (allowed to clear the cookie) back to `/login`;
  a 403 renders an explicit authorization error. `/login` hosts the accessible
  login form.
- `src/proxy.ts` redirects unauthenticated app routes to `/login` based on
  cookie presence only; it is UX, not authorization. The backend stays the
  authority.
- No token in `localStorage`/`sessionStorage`, response bodies, or client
  bundles; no direct browser→FastAPI authenticated calls.

F2 adds the app shell and the base design system (ADR-0005):

- `src/app/(app)/layout.tsx` wraps the private route group with a skip link,
  `<header>`, labelled `<nav>` (`aria-current="page"`) and the logout action.
  `/login` stays outside the shell. `src/app/(app)/loading.tsx` uses the shared
  loading state.
- `src/components/` holds the primitives `Page` (one `<h1>` + `<main
  id="main-content">`), `Button` (`primary`/`secondary`, defaults to
  `type="button"`), `TextField` (label/hint/error wiring), and
  `LoadingState`/`EmptyState`/`ErrorState` live regions. The login form reuses
  `TextField` and `Button`.
- Design tokens (light/dark), a self-hosted font and presentational assistant
  components live in `globals.css` and `src/components/`
  ([guide](design-system.md), [ADR-0012](decisions/0012-design-system.md),
  accepted 2026-12-23). No component library.
  `ThemeSelector` stores the display theme in the non-sensitive `ma_theme` cookie;
  the root layout reads it to render `data-theme` without a flash.
- The UI is available in Spanish (default) and English (ADR-0011 amendment,
  2026-12-23). Copy lives in `src/lib/i18n/es.ts` and `en.ts`; `LanguageSelector`
  stores the choice in the non-sensitive `ma_locale` cookie, which the server reads to
  render the texts and `<html lang>`. Routes have no locale prefix.
- Navigation (ADR-0011, phase 1): `AppNav` lists Home, Movements, Budgets and
  Accounts and Assistant; `MovementsNav` links Movements, Recurring and Categories
  on those three routes.
- Assistant (F6): `/assistant` is a Server Component that loads account and
  category names and renders a Client Component holding the conversation in
  memory. `src/lib/assistant.ts` trims the resent history (40 messages, 4,000
  characters) and reads the proposal; `POST /api/assistant/chat` and
  `POST /api/assistant/actions/[id]/confirm` check `Origin`, the session cookie
  and input, and keep the backend status codes. The proposal card is built from
  `action`/`arguments` in the chosen language (the backend `summary` is not
  shown) and offers no confirmation when a name cannot be resolved or the action
  is unknown. A failed name lookup never replaces the chat with an error screen.
  Replies are rendered as Markdown (`react-markdown` + `remark-gfm`, for tables);
  raw HTML stays inert and links and images are dropped, because model output is
  untrusted and could be steered by stored data. The person's messages stay plain.

F3 adds categories (2026-12-14):

- `/categories` is a private Server Component: it reads the session cookie,
  calls `GET /categories/` and redirects to `/login` without a cookie or to
  `GET /api/session/expired` on a backend 401. A 403 and other failures render
  `ErrorState`, never an empty list. The screen uses `EmptyState` when the
  owner has no categories.
- `src/lib/api/client.ts` implements `listCategories`, `createCategory`,
  `updateCategory` and `deleteCategory` with the `ApiResponse<T>` envelope;
  `RequestOptions.method` now also accepts `PATCH`/`DELETE` with the same
  timeout, network and 401/403 mapping.
- `POST /api/categories` and `PATCH`/`DELETE /api/categories/[id]` are
  same-origin Route Handlers: they validate `Origin`, the session cookie and
  the name (trim, 1–100) and inject the Bearer token server-side. A backend
  409 maps to `duplicate_name` on create/update and `category_in_use` on
  delete, so the two conflicts are never confused.
- Client UX (`CategoriesManager`): local 1–100 validation before calling the
  server, inline edit per row, inline two-step delete confirmation (no custom
  modal), `role="alert"` errors and `router.refresh()` after every successful
  mutation. No optimistic state; the UI only renders backend data.
- `AppNav` lists `/categories` and marks it with `aria-current="page"`.

F4 adds movements (2026-12-14):

- `/movements` is a private Server Component: it reads the session cookie,
  loads `GET /movements/` and `GET /categories/` in parallel, redirects to
  `/login` without a cookie or to `GET /api/session/expired` on a backend 401,
  and renders `ErrorState` for 403 and other failures. With no categories it
  renders an `EmptyState` linking to `/categories`, because a movement needs a
  category.
- `src/lib/api/client.ts` implements `listMovements`, `createMovement`,
  `updateMovement` and `deleteMovement`. The amount stays an exact decimal
  string end to end; `deleteMovement` tolerates the backend's 200 response
  body while the browser handler returns 204.
- `POST /api/movements` and `PATCH`/`DELETE /api/movements/[id]` are
  same-origin Route Handlers. They validate `Origin`, the session cookie, the
  route id (UUID; malformed → 404 before calling the backend) and the body:
  `income`/`expense`, UUID category, positive string `amount` with at most two
  decimals, `YYYY-MM-DD` date and a description trimmed to `null` or at most
  255 characters. The amount is never parsed as a float. Backend
  401/403/404/422/network/timeout responses map to distinct error codes.
- `MovementsManager` alternates one create/edit form (first field focused on
  edit, Cancel clears it), keeps native labelled selects for type/category,
  and uses an inline two-step delete confirmation (no custom modal) with
  `router.refresh()` after mutations. Local validation is UX only; the backend
  remains authoritative and its 422 is shown as a generic movement error.
- The screen shows one month at a time (ADR-0011). Month, type, category,
  account and an optional date range that replaces the month live in the URL; a
  native GET form writes them and `GET /movements/` filters by owner in the
  backend (all parameters optional, no pagination). The UI distinguishes an
  empty month from filters with no matches and offers "Clear filters".
- `src/lib/api/browser.ts` centralizes the same-origin `fetch`/error-code
  handling shared by the categories and movements Client Components.
- `AppNav` also lists `/movements` with `aria-current="page"`.

B5 adds accounts (2026-12-14):

- `/movements` loads the owner's accounts alongside movements/categories and
  shows an Accounts section with the default Efectivo account and a form to
  add named accounts through the same-origin `/api/accounts` handler.
- Movement create/update requires an `account_id`; the form lets the user
  choose the account, and each listed movement displays its account name.
- Account ownership is enforced in the service and by the composite database
  foreign key `(account_id, user_id)`. Backend tests cover cross-owner API and
  direct database rejection. Browser portal flow was confirmed by the user.
- B5 originally shipped without account deletion, starting balance, account
  balance calculation, or own-account transfers. B5.1 (ADR-0008) adds those in
  the backend: `opening_balance`, derived balance and monthly history, account
  `PATCH`/`DELETE`, and `transfer` movements.

B5.1 adds accounts and transfers in the frontend (2026-12-17):

- `/accounts` is a private Server Component that loads owner-scoped accounts
  and the selected account's balance history via the server-only client.
  `AccountsManager` lists `opening_balance`/`balance` exactly as returned by
  the backend (never recalculated in the browser), marks the default account,
  creates accounts with optional exact opening balance, renames/edits opening
  balance, hides delete for the default account, and uses inline two-step
  delete confirmation with distinct 409 errors for default-account and
  in-use conflicts. Monthly history comes from `by_period` with account
  selector, empty/error/loading states and `router.push("/accounts?account=…")`.
- `POST /api/accounts` and `PATCH`/`DELETE /api/accounts/[id]` are same-origin
  Route Handlers validating `Origin`, session cookie, UUIDs and exact decimal
  bodies. Backend 409 detail distinguishes the default-account conflict from
  account-in-use; responses never include the token.
- `/movements` drops inline account creation (linking to `/accounts` instead),
  adds `Transferencia`/`transfer` with category hidden/cleared and distinct
  source (`account_id`) and destination (`transfer_account_id`) selects, and
  validates positive exact amounts. Editing a transfer keeps the type fixed
  and allows amount, accounts, date and description; income/expense cannot be
  changed into transfers. The list renders transfers as `origin → destination`
  without a category, and client filters handle nullable `category_id`.
- The `PATCH /api/movements/[id]` client path omits the non-applicable
  `category_id`/`transfer_account_id` field because the backend update schema
  rejects explicit nulls. The dashboard still reads only
  `GET /movements/summary`, where the backend excludes transfers.

F5 implements the monthly dashboard per [ADR-0006](decisions/0006-dashboard-monthly-summary.md):

- `/` selects the current month by default and accepts `?month=YYYY-MM` for
  month navigation.
- The server component requests summaries for the selected month and previous
  month from `GET /movements/summary`; the endpoint remains the source of all
  totals, with owner scope enforced by the backend.
- The page shows income, expenses, net balance, previous-month metrics, and
  category totals. Money stays in decimal strings and is formatted without a
  float conversion. Empty and API error states remain explicit.
- It also loads `/budgets/?period=` and `/categories/` server-side and shows
  budgets for the selected month with backend-derived `spent`/`remaining`, and
  `/accounts/` for each account's current balance, labelled as independent of the
  month and never added up (ADR-0011). Each section isolates its own load errors
  from the summary; the budgets link opens `/budgets` in the same month.
- When `GET /recurring-movements/due` reports pending occurrences, a notice shows how
  many and links to `/recurring-movements`; it never generates them (ADR-0011).

B6 frontend adds budgets and recurring movements (2026-12-22):

- `/budgets` is a private Server Component that shows one month at a time
  (`?month=YYYY-MM`, ADR-0011), loads that month's owner-scoped budgets and
  categories, renders backend `amount`/`spent`/`remaining` without local
  recalculation, offers create/edit/delete through same-origin Route Handlers,
  validates `YYYY-MM` and positive exact amounts (max two decimals), uses
  two-step inline deletion confirmation, and maps duplicate 409, 404, 403, 401
  expiry, timeout and network failures distinctly.
- `/recurring-movements` loads templates, categories and accounts server-side.
  The manager alternates create/edit with labelled selects, keeps `type` and
  `start_date` immutable on edit (PATCH omits them), sends blank optional
  description/end date as `null`, validates dates/amounts locally, confirms
  deactivation in two steps, and exposes an explicit generate button that calls
  `POST /api/recurring-movements/generate` and announces the returned
  `generated_count`; it never generates on page load.
- `POST /api/budgets`, `PATCH`/`DELETE /api/budgets/[id]`,
  `POST /api/recurring-movements`, `PATCH`/`DELETE /api/recurring-movements/[id]`
  and `POST /api/recurring-movements/generate` validate `Origin`, session cookie,
  UUID-shaped route IDs, request bodies/immutable fields, inject the Bearer token
  server-side and map upstream failures without exposing tokens.
- `src/lib/api/browser.ts` continues to centralize same-origin client fetches and
  now returns parsed success bodies so the explicit generation count can be
  displayed; 204 responses remain valid success. `AppNav` includes `/budgets`
  and `/recurring-movements`.

F7 hardens the frontend (2026-12-17):

- Baseline security headers are configured in `frontend/next.config.ts`:
  Content-Security-Policy (`'self'` plus `'unsafe-inline'` for Next.js inline
  bootstrap scripts; `'unsafe-eval'` only in development), `nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy`.
- `src/app/(app)/error.tsx` catches unexpected page errors with the shared
  `ErrorState` and a retry action, logging the error; `src/app/not-found.tsx`
  renders a consistent 404. Server pages keep explicit 401/403/network/timeout
  handling, and `/api/accounts` maps upstream errors like the other handlers.
- Accessibility audit is recorded in [a11y-audit.md](a11y-audit.md).
- Frontend CI (`.github/workflows/ci.yml`, Node 20) runs lint, tests and build;
  `frontend/.nvmrc` and `engines.node` pin Node `>=20`.

Implemented frontend scope and later phases:
- Dashboard and summaries (F5) on top of the backend `/movements/summary` (implemented per ADR-0006).
- Budgets, recurring movements and selected-month dashboard budget progress (B6/ADR-0009) implemented in backend/API and frontend with automated tests and a browser walkthrough (2026-12-24).
- Hardening (F7) implemented; baseline CSP keeps `'unsafe-inline'` until a per-request nonce strategy is added.
- Assistant amounts (KI-BE-010, 2026-12-23): `create_movement` refuses a proposal 1,000 or 1,000,000 times smaller than a figure typed in the conversation; it never converts amounts.
- Assistant UI (F6) implemented (2026-12-23) over the B7 backend (read-only tools plus persisted single-use mutation confirmation, migration `e5b1d9c3a742`), with automated tests and a browser walkthrough against the real local Qwen 3.5 runtime and a disposable database.
- State management and a richer component/design system (add only on real need).
- Password change (ADR-0013) implemented (2026-12-24): `/password`, linked next to sign out, posts to `POST /api/password`, which checks `Origin` and replaces the session cookie without returning the token.
- Refresh tokens, revocation on logout and CSRF double-submit (future ADR).

Frontend route guards are UX only; backend authorization is mandatory. Never
place JWT secrets, DB credentials, or model-provider secrets in the client bundle.

## 10. Local development topology

- Root `.env`: Compose interpolation for PostgreSQL container.
- `backend/.env`: backend Pydantic settings when working directory is `backend/`.
- Sanitized templates: root `.env.example`, `backend/.env.example` and `frontend/.env.example` (never commit real secrets).
- Backend settings include `DB_ECHO` (default `false`), `CORS_ORIGINS` (JSON array) and optional local assistant settings `AI_BASE_URL`/`AI_MODEL` (OpenAI-compatible runtime), `AI_TIMEOUT_SECONDS`, `AI_TURN_TIMEOUT_SECONDS`, `AI_MAX_TOOL_ROUNDS` and `AI_PENDING_ACTION_TTL_SECONDS` (see `backend/.env.example`).
- Frontend server-only settings: `API_BASE_URL` (default example `http://127.0.0.1:8000`); copy `frontend/.env.example` to `frontend/.env.local` for local runs.
- Bootstrap the first admin from `backend/`:
  `uv run python -m backend.cli.bootstrap_admin --email admin@example.com`
  (omit `--password` to be prompted without echo).
- Recover any account from `backend/`:
  `uv run python -m backend.cli.reset_password --email admin@example.com`.
- PostgreSQL container port 5432, host port 5433.
- FastAPI development server defaults to host port 8000.
- Run Alembic and Uvicorn from `backend/` so the relative `.env` path resolves as intended.

Be careful: Pydantic Settings' `env_file=".env"` is relative to the process working directory. If commands are launched from repository root, `backend/.env` may not be loaded. Either keep documented working-directory discipline or make settings path resolution robust.

## 11. Architecture decisions to record (ADRs)

ADRs live under `docs/decisions/`. Recorded:

- [ADR-0001](decisions/0001-movement-ownership-and-categories.md): movement ownership, category semantics, user deletion.
- [ADR-0002](decisions/0002-money-dates-and-audit.md): money precision/currency, event dates, movement audit/soft-delete.
- [ADR-0003](decisions/0003-frontend-stack.md): frontend stack (Next.js App Router + TypeScript) and minimal tooling.
- [ADR-0004](decisions/0004-frontend-auth-and-token-storage.md): frontend auth via BFF, `httpOnly` session cookie, origin-checked mutations, stateless logout (FE-02).
- [ADR-0005](decisions/0005-frontend-ui-primitives.md): local UI primitives on Tailwind defaults, app shell and reusable states (FE-04).
- [ADR-0006](decisions/0006-dashboard-monthly-summary.md): monthly dashboard scope and month navigation (F5; implemented and visually verified).
- [ADR-0007](decisions/0007-accounts-and-movement-classification.md): owner-scoped cash/bank accounts and ordinary income/expense classification (B5 implemented and portal flow confirmed).
- [ADR-0008](decisions/0008-account-balances-and-transfers.md): opening balances, derived account balance/history and transfers between own accounts (accepted; B5.1 implemented and E2E-verified, closed 2026-12-18).
- [ADR-0009](decisions/0009-budgets-and-recurring-transactions.md): explicit monthly category budgets with derived progress and monthly recurring income/expense templates with explicit idempotent materialization (accepted 2026-12-18; backend/API implemented 2026-12-18; frontend UI + dashboard budget panel implemented 2026-12-22, browser walkthrough 2026-12-24).
- [ADR-0010](decisions/0010-ai-assistant-boundary-and-local-runtime.md): local OpenAI-compatible assistant boundary, typed service-backed tool allowlist, failure isolation and explicit confirmation for mutations (accepted 2026-12-22; B7 backend complete with read-only tools, `create_movement` pending-action confirmation and migration `e5b1d9c3a742`; full B7 E2E verified over HTTP with the real local runtime, plus mocked tests; F6 UI implemented).
- [ADR-0012](decisions/0012-design-system.md): design tokens, visual direction and presentational assistant components; replaces parts of ADR-0005 (accepted 2026-12-23).
- [ADR-0013](decisions/0013-password-change-and-admin-protection.md): own password change, session invalidation via a user token version, last-admin protection and CLI account recovery; amends ADR-0004 (accepted 2026-12-23; implemented 2026-12-24).

Still to record when decided:

- Data backup/export and privacy boundaries.

Each ADR should include context, decision, alternatives, consequences, and date/status.
