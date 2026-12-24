# MoneyAssistant

MoneyAssistant is a local-first personal finance assistant in development. The long-term goal is to help a person record, organize, understand, and query their financial activity through a conventional interface and an AI assistant, while keeping the application and data under their control.

> **Project status:** early development. The repository contains a FastAPI backend foundation and a Next.js frontend with BFF authentication, categories, movements, accounts/transfers, budgets, recurring movements, and a monthly dashboard. The AI assistant backend boundary (B7/ADR-0010) is implemented with typed read-only tools and confirmed pending mutations; the assistant screen (F6, `/assistant`) is its UI. This README distinguishes implemented foundations from planned product direction.

## Product direction

### Intended capabilities (roadmap, not currently implemented)

- Track income and expenses.
- Organize financial movements using categories.
- Review balances, summaries, trends, and spending patterns.
- Interact with financial data using natural language through an AI assistant (implemented for consultations and confirmed income/expense records).
- Run the AI model locally via an OpenAI-compatible local server (Qwen 3.5 tested); no cloud provider is wired in.
- Keep financial operations deterministic and validated in backend services; AI calls narrowly scoped typed tools rather than executing SQL or mutating the database directly.

### Current implementation

- FastAPI application and `/health` endpoint.
- JWT access-token creation and bearer-token validation utilities.
- User model, password hashing/verification, user service, and initial user endpoints.
- Admin-only user listing and deactivation, real HTTP 401 login failures, settings-driven JWT/CORS/DB echo, and centralized duplicate-email handling.
- CLI bootstrap for the first admin and CLI account recovery (no HTTP endpoints).
- Own password change at `/password` that closes the person's other sessions, and protection of the last active admin ([ADR-0013](docs/decisions/0013-password-change-and-admin-protection.md)).
- Focused backend tests for auth, authorization, JWT, CORS, deactivation, and password validation.
- Owner-scoped Category CRUD (create/list/update/delete) with per-user name uniqueness and a 409 when deleting a category that any movement references.
- Owner-scoped Movement CRUD (create/list/update/soft delete) with `ROUND_HALF_UP` money quantization to `NUMERIC(14,2)`, `COP`-only currency validation, event-date validation, and the same-user category invariant.
- Owner-scoped account balances and transfers (ADR-0008): `opening_balance` editable via `PATCH /accounts/{id}`, `balance` derived from non-deleted movements on `GET /accounts/`, monthly `GET /accounts/{id}/balance-history`, account rename/delete rules (`409` duplicate or referenced, default account protected), and single-row `transfer` movements between the owner's own accounts excluded from summaries.
- Owner-scoped summaries (`GET /movements/summary`): balance, totals per category, and monthly totals, with optional inclusive date filters; soft-deleted movements and transfers excluded and money serialized as exact strings.
- PostgreSQL migration enforcing `ON DELETE RESTRICT` on `movements.category_id`.
- SQLAlchemy async database setup.
- Alembic migrations for users, categories, movements, accounts, budgets, and recurring movements (including ownership/money/date/audit, the category FK delete rule, balances/transfers, and B6 constraints).
- PostgreSQL development service via Docker Compose.
- Initial Category and Movement ORM models.
- Minimal Next.js (App Router + TypeScript) frontend with lint and tests.
- Frontend BFF authentication (F1): `/login` form, `POST`/`DELETE /api/session`, `httpOnly` session cookie, a server-only typed API client, private routes and a UX-only `proxy.ts` redirect. The token never reaches the browser (ADR-0004).
- Accessible frontend shell and base design system (F2): private route group with skip link, header/nav/main landmarks, and reusable `Page`/`Button`/`TextField`/loading-empty-error components (ADR-0005), styled with the [design system](docs/design-system.md) tokens (ADR-0012).
- Categories UI (F3): `/categories` lists, creates, renames and deletes owner-scoped categories through same-origin Route Handlers, with local validation, distinct backend errors (409 duplicate vs in-use, 401/403/404/422, network) and inline delete confirmation.
- Movements UI (F4/B5.1): `/movements` lists, creates, edits and soft-deletes owner-scoped movements through same-origin Route Handlers, with exact decimal-string amounts, local validation, two-step delete confirmation, client-side date/category/type filters (the backend list route has no filters or pagination), account selection and `Transferencia`/`transfer` between the owner's own accounts (no category, immutable type on edit).
- Accounts UI (B5.1, ADR-0008): `/accounts` lists opening/current balances exactly as returned by the backend, creates accounts with optional opening balance, renames/edits opening balance, deletes with confirmation (default/in-use 409 handled distinctly) and renders monthly balance history from `by_period` with account selection and empty/error/loading states.
- Monthly dashboard (F5): `/` shows the selected month's income, expenses, net balance and category totals, with month navigation and a previous-month comparison from the owner-scoped backend summary endpoint (ADR-0006), plus the selected month's budgets with backend-derived spent/remaining values and each account's current balance (no total). It also tells the person how many recurring movements are due and links to `/recurring-movements`. All screens display amounts in Colombian COP style (dot thousands, comma decimals, e.g. `1.555.455,00`) through `frontend/src/lib/format.ts`; API/input values stay exact dot-decimal strings.
- Budgets UI (B6/ADR-0009): `/budgets` shows one month at a time (`?month=YYYY-MM`) and lists, creates, edits and deletes owner-scoped monthly category budgets through same-origin Route Handlers, displaying backend `spent`/`remaining` exactly, with local month/amount validation, distinct 409 duplicate mapping, 401 expiry handling and two-step delete confirmation.
- Recurring movements UI (B6/ADR-0009): `/recurring-movements` manages monthly income/expense templates (income/expense only, immutable type and start date on edit, optional description/end date) and exposes an explicit idempotent "Generate due movements" action reporting the backend `generated_count`; mutations use same-origin Route Handlers with confirmation before deactivation.
- Assistant backend (B7/ADR-0010): `POST /assistant/chat` requires auth, calls a backend-configured local OpenAI-compatible `/chat/completions` runtime with `httpx`, injects the server date/month, and runs a bounded allowlisted tool loop against owner-scoped services. Requests unrelated to the person's finances are refused with a fixed reply (`reject_out_of_scope`; model-dependent, see ADR-0010). Read-only tools cover monthly summaries, categories, accounts/balances, budget progress and monthly movements; `create_movement` only proposes a persisted pending action (`assistant_pending_actions`, migration `e5b1d9c3a742`) bound to the owner with TTL and single-use semantics. `POST /assistant/actions/{id}/confirm` requires a separate authenticated request, revalidates ownership/domain rules and executes atomically. Failures map to 503 (unavailable), 504 (timeout) and 502 (invalid model output/loop), with exact decimal money strings. A proposed amount 1,000 or 1,000,000 times smaller than a figure the person typed is refused, never converted. A chat turn also has a total time limit (`AI_TURN_TIMEOUT_SECONDS`, default and maximum 120 s): exceeding it returns 504 and saves no pending action; the frontend server client waits 130 s for chat and 10 s for every other call. The full B7 flow was verified end-to-end over real HTTP on 2026-12-22 against the local Qwen 3.5 runtime and a disposable isolated database: unauthenticated 401, all five read tools owner-scoped with exact figures, `create_movement` proposal without writing, foreign confirmation 404, explicit confirmation 200, replay 409 without duplicates, expired action 410 and domain revalidation 422 with rollback. The disposable database was dropped afterwards.
- Assistant UI (F6): `/assistant` keeps the conversation in screen memory, resends at most 40 messages of 4,000 characters, renders the reply's Markdown (tables included) through `react-markdown`, with HTML, links and images inert, and reaches the backend only through `POST /api/assistant/chat` and `POST /api/assistant/actions/[id]/confirm` (same `Origin`/cookie rules). The frontend builds the proposal card from `action` and `arguments` in the chosen language; nothing is written until the person presses confirm, an uncertain confirmation can be retried (409 means it was already recorded), and an unresolved name or unknown action cannot be confirmed.

Authentication hardening (B0), the isolated test suite (B1), category
ownership/delete rules (B2), movement CRUD with money/ownership validation (B3),
and owner-scoped summaries (B4) are in place. B5 account support is implemented
and verified with the PostgreSQL suite and local portal flow (ADR-0007).
Account balances, balance history and transfers between own accounts
([ADR-0008](docs/decisions/0008-account-balances-and-transfers.md)) are
implemented in backend services/API (migration `9b2e4d7a1c63`) and frontend
(`/accounts` and the transfer option in `/movements`) and E2E-verified against
a real backend with an isolated/disposable migrated database (2026-12-18).
Budgets and monthly recurring movements
([ADR-0009](docs/decisions/0009-budgets-and-recurring-transactions.md)) are
implemented in backend services/API with migration `c4a8e2f19b70` and PostgreSQL
tests, and in the frontend (`/budgets`, `/recurring-movements`, and the
selected-month budget panel on `/`). The AI assistant backend boundary
([ADR-0010](docs/decisions/0010-ai-assistant-boundary-and-local-runtime.md)) is
implemented with read-only tools, pending mutation confirmation persisted in
`assistant_pending_actions` (migration `e5b1d9c3a742`), and automated tests; its
read-only slice was verified end-to-end over HTTP against the local Qwen 3.5
runtime with a disposable isolated database. The assistant UI (F6) is
implemented at `/assistant`. Do not treat the current API as production-ready or expose it to an
untrusted network.

## Repository layout

```text
.
├── README.md
├── AGENTS.md
├── docker-compose.yml
├── .env                         # local only; never commit
├── docs/                        # architecture and decision records
├── frontend/                     # Next.js App Router, BFF auth + shell + financial UI
└── backend/
    ├── AGENTS.md
    ├── .env                     # local backend settings; never commit
    ├── pyproject.toml
    ├── uv.lock
    ├── alembic.ini
    ├── alembic/
    │   ├── env.py
    │   └── versions/
    └── src/backend/
        ├── main.py
        ├── ai/
        ├── api/
        ├── core/
        ├── exceptions/
        ├── models/
        ├── schemas/
        └── services/
```

See [docs/architecture.md](docs/architecture.md) for the current architecture, data flow, gaps, and proposed boundaries.

## Technology

### Implemented in the repository

- Python (requires `>=3.12.14` according to `backend/pyproject.toml`)
- FastAPI
- SQLAlchemy 2.x async
- PostgreSQL
- `asyncpg` (application async driver)
- Alembic
- Pydantic / pydantic-settings
- PyJWT
- `pwdlib[argon2]`
- `uv`
- Docker Compose
- pytest, pytest-asyncio, Ruff (development dependencies)
- Node.js + npm (frontend)
- Next.js (App Router) + React + TypeScript
- Tailwind CSS, ESLint
- Vitest + React Testing Library + jsdom

### Planned / undecided

- Frontend: Next.js App Router + TypeScript is chosen ([ADR-0003](docs/decisions/0003-frontend-stack.md)), auth/token storage is implemented per [ADR-0004](docs/decisions/0004-frontend-auth-and-token-storage.md), the base UI uses local primitives on Tailwind defaults instead of a component library ([ADR-0005](docs/decisions/0005-frontend-ui-primitives.md)), and the categories, movements, accounts/transfers, budgets, recurring movements, and monthly dashboard UI are implemented. Client-state approach remains undecided and can stay native until a concrete need appears.
- Local inference: a local OpenAI-compatible runtime with Qwen 3.5 is exposed through the backend-only assistant slice (ADR-0010); Ollama is not required.
- AI orchestration/tool interface: backend boundary implemented (ADR-0010) with read-only tools, confirmed pending mutation actions, mocked tests and real-LLM HTTP E2E of the full B7 flow; the F6 assistant UI is implemented.

## Local development

### Prerequisites

- Docker Engine / Docker Desktop with Compose
- Python compatible with the version in `backend/.python-version` and `backend/pyproject.toml`
- `uv`
- Node.js 20+ and npm (frontend)

### Environment variables

Compose reads the root `.env` for PostgreSQL container variables:

```dotenv
POSTGRES_DB=moneyassistant
POSTGRES_USER=moneyassistant
POSTGRES_PASSWORD=change-this-local-password
```

The backend settings are loaded from `backend/.env` when commands are run with `backend/` as the working directory:

```dotenv
DATABASE_URL=postgresql+asyncpg://moneyassistant:change-this-local-password@localhost:5433/moneyassistant
JWT_SECRET_KEY=change-me
JWT_ALGORITHM=HS256
JWT_ACCESS_TOKEN_EXPIRE_MINUTES=30
DB_ECHO=false
CORS_ORIGINS=["http://localhost:3000","http://127.0.0.1:3000"]
# Optional local OpenAI-compatible assistant runtime (backend-only).
# AI_BASE_URL=http://127.0.0.1:60255/v1
# AI_MODEL=AtomicChat/qwen35-9b-Q6_K
# AI_TIMEOUT_SECONDS=60
# Total time limit for one chat turn (maximum 120).
# AI_TURN_TIMEOUT_SECONDS=120
# AI_MAX_TOOL_ROUNDS=4
# AI_PENDING_ACTION_TTL_SECONDS=600
```

Use values consistent with your own local configuration. Never commit real secrets. `JWT_ALGORITHM` must be one of `HS256`, `HS384`, or `HS512`; both signing and verification use it. `JWT_SECRET_KEY` needs at least 32 bytes for `HS256`, 48 for `HS384` and 64 for `HS512`, or the API does not start; generate one with `uv run python -c "import secrets; print(secrets.token_urlsafe(64))"`. `CORS_ORIGINS` is a JSON array of explicit origins; `*` is rejected. Percent-encode special characters in the `DATABASE_URL` password (for example `%40` for `@`). Assistant settings are optional: without `AI_BASE_URL`/`AI_MODEL`, `/assistant/chat` returns 503. Sanitized templates are provided in `.env.example` and `backend/.env.example`.

### Start PostgreSQL

From the repository root:

```bash
docker compose up -d postgres
```

The Compose service maps host port `5433` to container port `5432` to avoid colliding with a local PostgreSQL instance.

### Install backend dependencies

```bash
cd backend
uv sync
```

### Apply migrations

Run from `backend/` so `backend/.env` is loaded:

```bash
uv run alembic upgrade head
```

### Create the first admin

No HTTP endpoint creates admins. From `backend/`:

```bash
uv run python -m backend.cli.bootstrap_admin --email admin@example.com
```

Omit `--password` to be prompted without echo. The command refuses if an admin already exists.

### Recover an account

From `backend/`, for any account, including an inactive admin:

```bash
uv run python -m backend.cli.reset_password --email admin@example.com
```

It prompts twice for the new password without echo, reactivates the account and closes its open sessions. The password cannot be passed as an argument.

### Run the API

```bash
uv run uvicorn backend.main:app --app-dir src --reload
```

The health endpoint is available at `http://127.0.0.1:8000/health`. FastAPI's interactive API docs are at `/docs`.

### Tests and lint

`backend/tests/` contains focused unit/HTTP tests for B0/B1 and database-backed tests for B2 category, B3 movement, B4 summary, B5/B5.1 accounts/transfers, B6 budgets/recurring ownership/validation/aggregation, and B7 assistant tools/pending-action confirmation (mocked LLM/`httpx`, auth, tool validation, bounds, exact money, confirmation expiry/single-use/ownership and error mapping). The database tests require the PostgreSQL service running and create/use an isolated `*_test` database (migrations are applied automatically). Frontend `npm test` covers pages, managers and same-origin Route Handlers for auth, categories, movements, accounts, budgets, recurring movements and the assistant.

```bash
cd backend
uv run pytest
uv run ruff check .
```

Backend last verified: `215 passed` and `All checks passed!` (2026-12-24). A real-LLM HTTP E2E of the completed B7 flow also passed on 2026-12-22 against the local Qwen 3.5 runtime with a disposable isolated database migrated to head (unauthenticated 401; all five read-only tools owner-scoped with exact figures `1234.56`/`234.56`/`1000.00`/`500.00`/`265.44`; proposal without movement write; foreign confirmation 404; explicit confirmation created exactly one movement; replay 409 without duplication; expiration 410; domain revalidation 422 with rollback and unconsumed action; 16 real model requests observed through a logging proxy). The disposable database was dropped afterwards and the development database was untouched. Frontend displays all amounts in Colombian COP style (dot thousands, comma decimals) and was re-verified with 247 tests, lint and build passing (2026-12-22).

### Frontend

Requires Node.js 20+ and npm. From `frontend/`:

```bash
npm install
cp .env.example .env.local   # API_BASE_URL=http://127.0.0.1:8000
npm run dev                  # http://localhost:3000
npm run lint
npm test                     # Vitest, non-watch
npm run build
```

`API_BASE_URL` is server-only and must point at the running FastAPI backend
(never `NEXT_PUBLIC_*`). `/login` posts to `POST /api/session`, which validates
`Origin`, calls the backend and stores the access token in an `httpOnly` session
cookie. `/` is private and loads the financial summary server-side; the backend
remains the authorization authority. Manual browser login→profile→logout was
verified against a local backend on 2026-12-14 before F5 replaced the home page.
The private route group renders an
accessible shell (skip link, `header`/`nav`/`main`, visible focus) and shares
the components under `src/components/`; `/login` stays outside the shell
([ADR-0005](docs/decisions/0005-frontend-ui-primitives.md)). `/categories`
loads the owner's categories server-side and mutates them through
`POST /api/categories` and `PATCH`/`DELETE /api/categories/[id]`, which validate
`Origin`, use the session cookie and inject the Bearer token server-side.
`/movements` loads movements, categories and accounts server-side and mutates
them through `POST /api/movements` and `PATCH`/`DELETE /api/movements/[id]` with
the same `Origin`/cookie/Bearer rules; it supports transfers between the
owner's own accounts. `/accounts` loads accounts and monthly balance history
server-side and mutates through `POST /api/accounts` and `PATCH`/`DELETE
/api/accounts/[id]` (Origin/cookie/Bearer rules, exact opening balances,
distinct 409 default-account/in-use errors). `/budgets` mutates through
`POST /api/budgets` and `PATCH`/`DELETE /api/budgets/[id]`, showing
backend-derived spent/remaining amounts; `/recurring-movements` mutates through
`POST /api/recurring-movements`, `PATCH`/`DELETE /api/recurring-movements/[id]`
and the explicit `POST /api/recurring-movements/generate` action. Amounts stay
exact decimal strings (at most two decimals in the UI) and are never parsed as
floats; they are formatted for display only in `src/lib/format.ts` (dot
thousands, comma decimals, e.g. `1.555.455,00`). `/movements` shows one month at a time; the month, type, category, account and an
optional date range live in the URL and the backend does the filtering (no
pagination).
Frontend lint/test/build was verified green with 374 tests (2026-12-24). The B6 budget/recurring UI was verified with
automated RTL and Route Handler tests and in a browser against a real backend with a
disposable database (2026-12-24). The B5.1 E2E flow was verified end-to-end in Chrome headless
against a real backend with an isolated/disposable database migrated to
`9b2e4d7a1c63` (2026-12-18): accounts, balances, monthly history,
default/in-use 409s, transfer create/edit and unchanged dashboard totals; the
disposable database was removed afterwards.

The F5 monthly dashboard was visually reviewed by the project owner on
2026-12-14 against an isolated local E2E database with synthetic November and
December 2026 movements. Frontend test/lint/build pass (363 tests, including
F5/budget-panel tests in `frontend/src/app/(app)/page.test.tsx`).

F7 hardening (2026-12-17): manual a11y audit in `docs/a11y-audit.md`, baseline
security headers/CSP in `frontend/next.config.ts`, app error boundary and 404
page, critical-flow tests (proxy, server pages, error boundary) and a frontend
CI workflow (`.github/workflows/ci.yml`, Node 20). The production bundle was
checked to contain no `.env` secret values. Since 2026-12-24 the same workflow
also runs Ruff and the backend tests against a PostgreSQL 18 service container.

## Current API surface

This is a description of routes found in the current code, not a promise of stable API contracts:

| Method | Route | Current purpose |
|---|---|---|
| GET | `/health` | Basic health response |
| POST | `/auth/login` | Verify credentials; 401 on failure, `TokenResponse` on success |
| GET | `/users/me` | Return the authenticated user's profile |
| POST | `/users/me/password` | Change your own password; 200 with a new `TokenResponse` (earlier tokens → 401); wrong current password → 400; invalid new password → 422 |
| POST | `/users/` | Create a user; ADMIN only |
| GET | `/users/` | List users; ADMIN only |
| DELETE | `/users/{user_id}` | Deactivate a user (`active=false`); ADMIN only; the last active admin → 409; hard delete is not exposed |
| POST | `/categories/` | Create a category for the authenticated user; 201 |
| GET | `/categories/` | List only the authenticated user's categories; 200 |
| PATCH | `/categories/{category_id}` | Rename the authenticated user's category; 200; missing/foreign → 404, duplicate → 409 |
| DELETE | `/categories/{category_id}` | Delete an empty category (budgets cascade); 200; missing/foreign → 404, has movements or an active recurring template → 409 |
| GET | `/accounts/` | List the authenticated user's accounts with exact `opening_balance` and derived `balance`; 200 |
| POST | `/accounts/` | Create an account for the authenticated user; optional `opening_balance`; 201; duplicate name → 409; invalid → 422 |
| PATCH | `/accounts/{account_id}` | Rename and/or edit opening balance; 200; missing/foreign → 404, duplicate → 409, null/invalid → 422 |
| DELETE | `/accounts/{account_id}` | Delete an empty non-default account; 200; missing/foreign → 404; default, referenced by movements or by an active recurring template → 409 |
| GET | `/accounts/{account_id}/balance-history` | Derived closing balance per `YYYY-MM` plus balance as of `date_to`; optional inclusive `date_from`/`date_to`; missing/foreign → 404; inverted range → 422 |
| POST | `/movements/` | Create an income/expense or `transfer` for the authenticated user; 201; foreign/unknown category/account or invalid transfer → 422; invalid money/currency/date → 422 |
| GET | `/movements/` | List the authenticated user's non-deleted movements; optional inclusive `date_from`/`date_to`, `type`, `category_id`, `account_id` (either side of a transfer); 200; order `occurred_at DESC, created_at DESC`; inverted range → 422 |
| GET | `/movements/summary` | Balance, per-category and monthly totals for the authenticated user; excludes transfers and soft-deleted rows; optional inclusive `date_from`/`date_to`; 200; inverted range → 422 |
| PATCH | `/movements/{movement_id}` | Partially update the authenticated user's movement; type cannot change to/from `transfer`; 200; missing/foreign/soft-deleted → 404 |
| DELETE | `/movements/{movement_id}` | Soft delete (`deleted_at`), never hard delete; 200; missing/foreign/soft-deleted → 404 |
| GET | `/budgets/` | List the authenticated user's monthly budgets with derived `spent`/`remaining`; optional `period` (`YYYY-MM`); 200; invalid period → 422 |
| POST | `/budgets/` | Create an explicit category/month budget; 201; duplicate category/period → 409; foreign/unknown category or invalid period/amount → 422 |
| GET | `/budgets/{budget_id}` | Fetch one owned budget with derived progress; 200; missing/foreign → 404 |
| PATCH | `/budgets/{budget_id}` | Update amount/category/period; 200; missing/foreign → 404; duplicate → 409; invalid/null → 422 |
| DELETE | `/budgets/{budget_id}` | Delete a budget; 200; missing/foreign → 404 |
| GET | `/recurring-movements/` | List the authenticated user's active recurring templates; 200 |
| POST | `/recurring-movements/` | Create a monthly income/expense recurring template; 201; transfer/foreign or unknown refs/invalid dates or amounts → 422 |
| GET | `/recurring-movements/due` | Count the due occurrences that `generate` would create now, without writing; 200 with `due_count` |
| GET | `/recurring-movements/{recurring_id}` | Fetch one active owned template; 200; missing/foreign/deactivated → 404 |
| PATCH | `/recurring-movements/{recurring_id}` | Update mutable template fields (schedule/type immutable); 200; missing/foreign/deactivated → 404; invalid → 422 |
| DELETE | `/recurring-movements/{recurring_id}` | Deactivate template without removing generated movements; 200; missing/foreign/deactivated → 404 |
| POST | `/recurring-movements/generate` | Explicitly materialize due occurrences through `min(end_date, today)` idempotently; 200 with `generated_count` and created movements |

Login failures use real HTTP 401. Admin routes require authentication and the ADMIN role. `DELETE /users/{user_id}` is a soft deactivation per ADR-0001. Category and movement routes require any authenticated user (admins see only their own rows) and never accept or return `user_id`. Movement responses serialize `amount` as an exact JSON string (two decimals), not a binary float.

## Data model snapshot

- **User:** UUID, optional full name, unique email, password hash, role, created timestamp, active flag, `token_version` (raised to close every session), failed login count and lock expiry (3 wrong passwords lock the account for 5 minutes; `reset_password` unlocks it).
- **Category:** UUID, owner (`user_id`), and name; unique per owner (`user_id`, `name`).
- **Account:** UUID, owner (`user_id`), name (unique per owner), default flag, `opening_balance` (`NUMERIC(14,2)`); `balance` is derived from non-deleted movements, never stored.
- **Movement:** UUID, owner (`user_id`), income/expense/transfer type, nullable category reference, account reference, nullable transfer destination account reference, optional description, `amount` (`NUMERIC(14,2)`), `currency` (default `COP`), `occurred_at`, `created_at`, and nullable `deleted_at`. Transfers have source/destination accounts, no category, and are excluded from summaries. Recurring-generated movements also carry `recurring_movement_id` and `scheduled_occurrence_date` (unique together, both null for ordinary movements).
- **Budget:** UUID, owner (`user_id`), category reference, `period` (`YYYY-MM`), positive `amount` (`NUMERIC(14,2)`), unique per owner/category/period; `spent`/`remaining` are derived, never stored. Category deletion cascades budgets.
- **RecurringMovement:** UUID, owner (`user_id`), income/expense type, category and account references, positive `amount` (`NUMERIC(14,2)`), optional description, `start_date`, optional `end_date`, and nullable `deleted_at`; monthly schedule with `start_date` day clamped to shorter months.

Ownership, category scoping, money/dates/audit, and soft-delete follow
[ADR-0001](docs/decisions/0001-movement-ownership-and-categories.md) and
[ADR-0002](docs/decisions/0002-money-dates-and-audit.md). The schema is
implemented in the ORM and applied by Alembic revisions `798da5c8dae3` and
`57a9a9ae0a94` (the latter sets `ON DELETE RESTRICT` on
`movements.category_id`). Category and movement service-layer ownership and
routes are implemented (B2/B3), and owner-scoped summaries are implemented
(B4).

## Security notes

- Never return `password_hash` in API responses.
- Keep secrets in ignored `.env` files; provide sanitized `.env.example` files when adding configuration.
- Enforce authorization in backend routes/services, not in the frontend or LLM prompt.
- Scope every financial query and mutation to the authenticated owner once user-owned data is introduced.
- Avoid logging credentials, JWTs, or personal financial details.
- Treat AI output and tool arguments as untrusted input and validate them with schemas and service-level rules.
- Do not expose this early-stage service publicly without reviewing authentication, authorization, error handling, CORS, migrations, and tests.

## Development principles

1. Keep business rules in services/domain logic, not route handlers or UI components.
2. Use Pydantic schemas for request/response contracts and SQLAlchemy models for persistence.
3. Use async SQLAlchemy consistently in request paths.
4. Make financial mutations explicit, validated, auditable, and reversible where appropriate.
5. Add tests for authorization and monetary invariants before adding AI-driven mutation tools.
6. Update architecture documentation when a decision changes.

## Documentation

- [Project status and traceability](docs/status.md) — what is done, broken, pending, and needs validation
- [Roadmap by milestones](docs/roadmap.md) — backend and frontend phases with priorities and exit criteria
- [Architecture and decisions](docs/architecture.md)
- [Decision records](docs/decisions/)
- [Root agent instructions](AGENTS.md)
- [Backend agent instructions](backend/AGENTS.md)
- [Frontend agent instructions](frontend/AGENTS.md)
