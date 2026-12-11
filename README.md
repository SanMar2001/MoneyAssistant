# MoneyAssistant

MoneyAssistant is a local-first personal finance assistant in development. The long-term goal is to help a person record, organize, understand, and query their financial activity through a conventional interface and an AI assistant, while keeping the application and data under their control.

> **Project status:** early development. The repository currently contains a partial FastAPI backend foundation. The frontend directory is not implemented, and AI/Ollama integration is not present in the tracked code. This README distinguishes implemented foundations from planned product direction.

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
- SQLAlchemy async database setup.
- Alembic migrations for users, categories, and movements.
- PostgreSQL development service via Docker Compose.
- Initial Category and Movement ORM models.

Some endpoints and authorization boundaries are incomplete. Do not treat the current API as production-ready or expose it to an untrusted network.

## Repository layout

```text
.
├── README.md
├── AGENTS.md
├── docker-compose.yml
├── .env                         # local only; never commit
├── docs/                        # architecture and decision records
├── frontend/                     # planned; only agent instructions, no implementation yet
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

### Planned / undecided

- Frontend: Next.js was previously considered, but no frontend code or package manifest is committed. Confirm App Router, styling, component library, and client-state approach before treating them as decisions.
- Local inference: Ollama and Qwen were discussed, but there is no integration in the current tracked backend.
- AI orchestration/tool interface: not implemented; define it only after the core financial domain and authorization model are stable.

## Local development

### Prerequisites

- Docker Engine / Docker Desktop with Compose
- Python compatible with the version in `backend/.python-version` and `backend/pyproject.toml`
- `uv`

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
```

Use values consistent with your own local configuration. Never commit real secrets. The code currently signs tokens using HS256 directly; `JWT_ALGORITHM` is declared in settings but is not used by `create_access_token` or token decoding. Keep it set to HS256 until that implementation is reconciled.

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

### Run the API

```bash
uv run uvicorn backend.main:app --app-dir src --reload
```

The health endpoint is available at `http://127.0.0.1:8000/health`. FastAPI's interactive API docs are at `/docs`.

### Tests and lint

The `tests/` directory currently has no committed tests.

```bash
cd backend
uv run pytest
uv run ruff check .
```

## Current API surface

This is a description of routes found in the current code, not a promise of stable API contracts:

| Method | Route | Current purpose |
|---|---|---|
| GET | `/health` | Basic health response |
| POST | `/auth/login` | Verify credentials and create a JWT |
| GET | `/users/me` | Return the authenticated user's profile |
| POST | `/users/` | Create a user; currently requires the ADMIN role |
| GET | `/users/` | List users; authorization currently needs review |
| DELETE | `/users/{user_id}` | Delete a user; authorization currently needs review |

The login handler currently returns an object containing a `status` field instead of consistently setting the HTTP response status. Review and correct this before documenting it as a stable contract. The `GET /users/` and `DELETE /users/{user_id}` routes currently lack authentication/authorization dependencies.

## Data model snapshot

- **User:** UUID, optional full name, unique email, password hash, role, created timestamp, active flag.
- **Category:** UUID, owner (`user_id`), and name; unique per owner (`user_id`, `name`).
- **Movement:** UUID, owner (`user_id`), income/expense type, category reference, optional description, `amount` (`NUMERIC(14,2)`), `currency` (default `COP`), `occurred_at`, `created_at`, and nullable `deleted_at`.

Ownership, category scoping, money/dates/audit, and soft-delete follow
[ADR-0001](docs/decisions/0001-movement-ownership-and-categories.md) and
[ADR-0002](docs/decisions/0002-money-dates-and-audit.md). The schema is
implemented in the ORM and applied by Alembic revision `798da5c8dae3`.
Service-layer ownership enforcement and ledger endpoints are still pending, so
do not assume the API safely supports private per-user ledgers yet.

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
- [Frontend agent instructions (planned workspace)](frontend/AGENTS.md)
