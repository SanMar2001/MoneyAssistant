# MoneyAssistant

MoneyAssistant is a local-first personal finance assistant in development. The long-term goal is to help a person record, organize, understand, and query their financial activity through a conventional interface and an AI assistant, while keeping the application and data under their control.

> **Project status:** early development. The repository contains a FastAPI backend foundation and a Next.js frontend with BFF authentication, categories, movements, and a monthly dashboard. AI/Ollama integration is not present in the tracked code. This README distinguishes implemented foundations from planned product direction.

## Product direction

### Intended capabilities (roadmap, not currently implemented)

- Track income and expenses.
- Organize financial movements using categories.
- Review balances, summaries, trends, and spending patterns.
- Interact with financial data using natural language through an AI assistant.
- Run the AI model locally (the previously considered direction is Ollama with a Qwen 3.5 9B-class model; this is not wired into the code yet).
- Keep financial operations deterministic and validated in backend services; AI should call narrowly scoped tools/API operations rather than execute SQL or mutate the database directly.

### Current implementation

- FastAPI application and `/health` endpoint.
- JWT access-token creation and bearer-token validation utilities.
- User model, password hashing/verification, user service, and initial user endpoints.
- Admin-only user listing and deactivation, real HTTP 401 login failures, settings-driven JWT/CORS/DB echo, and centralized duplicate-email handling.
- CLI bootstrap for the first admin (no HTTP endpoint).
- Focused backend tests for auth, authorization, JWT, CORS, deactivation, and password validation.
- Owner-scoped Category CRUD (create/list/update/delete) with per-user name uniqueness and a 409 when deleting a category that any movement references.
- Owner-scoped Movement CRUD (create/list/update/soft delete) with `ROUND_HALF_UP` money quantization to `NUMERIC(14,2)`, `COP`-only currency validation, event-date validation, and the same-user category invariant.
- Owner-scoped summaries (`GET /movements/summary`): balance, totals per category, and monthly totals, with optional inclusive date filters; soft-deleted movements excluded and money serialized as exact strings.
- PostgreSQL migration enforcing `ON DELETE RESTRICT` on `movements.category_id`.
- SQLAlchemy async database setup.
- Alembic migrations for users, categories, and movements (including ownership/money/date/audit and the category FK delete rule).
- PostgreSQL development service via Docker Compose.
- Initial Category and Movement ORM models.
- Minimal Next.js (App Router + TypeScript) frontend with lint and tests.
- Frontend BFF authentication (F1): `/login` form, `POST`/`DELETE /api/session`, `httpOnly` session cookie, a server-only typed API client, private routes and a UX-only `proxy.ts` redirect. The token never reaches the browser (ADR-0004).
- Accessible frontend shell and base design system (F2): private route group with skip link, header/nav/main landmarks, and reusable `Page`/`Button`/`TextField`/loading-empty-error components on Tailwind defaults (ADR-0005).
- Categories UI (F3): `/categories` lists, creates, renames and deletes owner-scoped categories through same-origin Route Handlers, with local validation, distinct backend errors (409 duplicate vs in-use, 401/403/404/422, network) and inline delete confirmation.
- Movements UI (F4): `/movements` lists, creates, edits and soft-deletes owner-scoped movements through same-origin Route Handlers, with exact decimal-string amounts, local validation, two-step delete confirmation and client-side date/category/type filters (the backend list route has no filters or pagination).
- Monthly dashboard (F5): `/` shows the selected month's income, expenses, net balance and category totals, with month navigation and a previous-month comparison from the owner-scoped backend summary endpoint (ADR-0006).

Authentication hardening (B0), the isolated test suite (B1), category
ownership/delete rules (B2), movement CRUD with money/ownership validation (B3),
and owner-scoped summaries (B4) are in place. B5 account support is implemented
and verified with the PostgreSQL suite and local portal flow (ADR-0007).
Budgets, recurring movements, and AI
tooling are also pending, so do not treat the current API as production-ready
or expose it to an untrusted network.

## Repository layout

```text
.
├── README.md
├── AGENTS.md
├── docker-compose.yml
├── .env                         # local only; never commit
├── docs/                        # architecture and decision records
├── frontend/                     # Next.js App Router, BFF auth + shell + categories + movements UI (F4)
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

- Frontend: Next.js App Router + TypeScript is chosen ([ADR-0003](docs/decisions/0003-frontend-stack.md)), auth/token storage is implemented per [ADR-0004](docs/decisions/0004-frontend-auth-and-token-storage.md), the base UI uses local primitives on Tailwind defaults instead of a component library ([ADR-0005](docs/decisions/0005-frontend-ui-primitives.md)), and the categories, movements, and monthly dashboard UI are implemented. Client-state approach remains undecided and can stay native until a concrete need appears.
- Local inference: Ollama and Qwen were discussed, but there is no integration in the current tracked backend.
- AI orchestration/tool interface: not implemented; define it only after the core financial domain and authorization model are stable.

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
JWT_SECRET_KEY=replace-with-a-long-random-secret
JWT_ALGORITHM=HS256
JWT_ACCESS_TOKEN_EXPIRE_MINUTES=30
DB_ECHO=false
CORS_ORIGINS=["http://localhost:3000","http://127.0.0.1:3000"]
```

Use values consistent with your own local configuration. Never commit real secrets. `JWT_ALGORITHM` must be one of `HS256`, `HS384`, or `HS512`; both signing and verification use it. `CORS_ORIGINS` is a JSON array. Sanitized templates are provided in `.env.example` and `backend/.env.example`.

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

### Run the API

```bash
uv run uvicorn backend.main:app --app-dir src --reload
```

The health endpoint is available at `http://127.0.0.1:8000/health`. FastAPI's interactive API docs are at `/docs`.

### Tests and lint

`backend/tests/` contains focused unit/HTTP tests for B0/B1 and database-backed tests for B2 category, B3 movement, and B4 summary ownership/validation/aggregation. The database tests require the PostgreSQL service running and create/use an isolated `*_test` database (migrations are applied automatically).

```bash
cd backend
uv run pytest
uv run ruff check .
```

Last verified for B4: `95 passed` and `All checks passed!`. PostgreSQL must be running; the suite does not use the development database.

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
`/movements` loads movements and categories server-side and mutates them through
`POST /api/movements` and `PATCH`/`DELETE /api/movements/[id]` with the same
`Origin`/cookie/Bearer rules. Amounts stay exact decimal strings (at most two
decimals in the UI) and are never parsed as floats; date/category/type filters
run in the client because the backend list route has no filters or pagination.
Frontend lint/test/build was last verified green with 123 tests, and the
movements UI was verified end-to-end against a local backend in Chrome headless
on 2026-12-14.

The F5 monthly dashboard was visually reviewed by the project owner on
2026-12-14 against an isolated local E2E database with synthetic November and
December 2026 movements. Frontend test/lint/build pass (123 tests, including
F5-specific tests in `frontend/src/app/(app)/page.test.tsx`).

F7 hardening (2026-12-17): manual a11y audit in `docs/a11y-audit.md`, baseline
security headers/CSP in `frontend/next.config.ts`, app error boundary and 404
page, critical-flow tests (proxy, server pages, error boundary) and a frontend
CI workflow (`.github/workflows/ci.yml`, Node 20). The production bundle was
checked to contain no `.env` secret values.

## Current API surface

This is a description of routes found in the current code, not a promise of stable API contracts:

| Method | Route | Current purpose |
|---|---|---|
| GET | `/health` | Basic health response |
| POST | `/auth/login` | Verify credentials; 401 on failure, `TokenResponse` on success |
| GET | `/users/me` | Return the authenticated user's profile |
| POST | `/users/` | Create a user; ADMIN only |
| GET | `/users/` | List users; ADMIN only |
| DELETE | `/users/{user_id}` | Deactivate a user (`active=false`); ADMIN only; hard delete is not exposed |
| POST | `/categories/` | Create a category for the authenticated user; 201 |
| GET | `/categories/` | List only the authenticated user's categories; 200 |
| PATCH | `/categories/{category_id}` | Rename the authenticated user's category; 200; missing/foreign → 404, duplicate → 409 |
| DELETE | `/categories/{category_id}` | Delete an empty category; 200; missing/foreign → 404, has movements → 409 |
| POST | `/movements/` | Create a movement for the authenticated user; 201; foreign/unknown category → 422; invalid money/currency/date → 422 |
| GET | `/movements/` | List the authenticated user's non-deleted movements; 200; order `occurred_at DESC, created_at DESC` |
| GET | `/movements/summary` | Balance, per-category and monthly totals for the authenticated user; optional inclusive `date_from`/`date_to`; 200; inverted range → 422 |
| PATCH | `/movements/{movement_id}` | Partially update the authenticated user's movement; 200; missing/foreign/soft-deleted → 404 |
| DELETE | `/movements/{movement_id}` | Soft delete (`deleted_at`), never hard delete; 200; missing/foreign/soft-deleted → 404 |

Login failures use real HTTP 401. Admin routes require authentication and the ADMIN role. `DELETE /users/{user_id}` is a soft deactivation per ADR-0001. Category and movement routes require any authenticated user (admins see only their own rows) and never accept or return `user_id`. Movement responses serialize `amount` as an exact JSON string (two decimals), not a binary float.

## Data model snapshot

- **User:** UUID, optional full name, unique email, password hash, role, created timestamp, active flag.
- **Category:** UUID, owner (`user_id`), and name; unique per owner (`user_id`, `name`).
- **Movement:** UUID, owner (`user_id`), income/expense type, category reference, optional description, `amount` (`NUMERIC(14,2)`), `currency` (default `COP`), `occurred_at`, `created_at`, and nullable `deleted_at`.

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
