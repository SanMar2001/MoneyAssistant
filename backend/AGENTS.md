# Backend agent instructions

Scope: `backend/`. These instructions supplement the repository-root `AGENTS.md`.

## Stack and commands

- Python `>=3.12.14` per `pyproject.toml`
- `uv` dependency/workspace management
- FastAPI, SQLAlchemy async, asyncpg, PostgreSQL
- Alembic migrations
- Pydantic Settings
- PyJWT
- `pwdlib[argon2]`
- pytest / pytest-asyncio / Ruff

Run commands from this directory unless a command explicitly says otherwise:

```bash
uv sync
uv run uvicorn backend.main:app --app-dir src --reload
uv run alembic upgrade head
uv run pytest
uv run ruff check .
```

Settings currently load `.env` relative to the current working directory. Running from `backend/` is the expected documented workflow.

## Existing package organization

- `src/backend/main.py`: FastAPI app and router registration.
- `api/`: HTTP routers and dependencies.
- `core/`: config, database, security, roles.
- `exceptions/`: domain/application exceptions.
- `models/`: SQLAlchemy entities and `Base`.
- `schemas/`: Pydantic API contracts.
- `services/`: application/business operations.

Keep routers thin. Services should accept explicit dependencies (such as `AsyncSession`) and should not instantiate global sessions.

## Persistence rules

- Use async SQLAlchemy in request flows.
- Use the provided session dependency; do not create unmanaged sessions per operation.
- Keep transactions explicit and predictable.
- Add constraints/indexes where domain invariants require them.
- Generate Alembic revisions, then review them manually.
- Never edit a migration already applied to a shared/local database; add a follow-up revision.
- Consider PostgreSQL enum lifecycle and downgrade behavior in migrations.
- Current `Movement.amount` is `NUMERIC(14, 2)` / `Decimal` (B3); never
  reintroduce floats for money.

## API and error handling

- Use typed Pydantic request/response models.
- Return actual HTTP status codes, not merely a `status` property in a JSON body.
- Keep response envelope conventions consistent if retained.
- Never expose ORM internals or password hashes.
- Add centralized exception handling or consistent translation for known service errors.
- Validate UUIDs and domain values at request boundaries.

## Security requirements

- Authenticate every private endpoint.
- Authorize administrative operations explicitly.
- Enforce object ownership in every financial read/write query; filtering only in frontend is forbidden.
- Do not assume a `UserRole.USER` role means access to every user-owned record.
- Never log raw passwords, password hashes, bearer tokens, JWT secrets, or sensitive financial records.
- Use constant-time password verification via the configured password-hashing library.
- Avoid arbitrary algorithm selection from untrusted JWT headers; configure and enforce an explicit allowlist.
- Do not weaken access controls for convenience.
- A new way to issue tokens must include `ver` (`users.token_version`); anything that
  changes a password must raise it (ADR-0013). Never leave zero active admins.

## Financial domain

Before implementing transactions:
- Define owner/user relationship and ensure isolation.
- Decide category ownership/global defaults.
- Use Decimal/Numeric and explicit currency semantics.
- Distinguish transaction/event date from record creation time.
- Model transfers without double-counting income/expense if accounts are introduced.
- Validate positive/negative amount conventions consistently.
- Add tests for rounding, totals, category ownership, and cross-user access.

## AI tools

- LLM calls belong in the dedicated `ai/` orchestration boundary plus
  `services/assistant_service.py`, not inside CRUD routes.
- Expose a small allowlist of typed tool functions backed by services.
- Revalidate actor identity, ownership, and permissions on every tool invocation.
- Require explicit confirmation for mutations: `assistant_pending_actions` are
  owner-bound, expiring, single-use and executed only via
  `POST /assistant/actions/{id}/confirm` with revalidation in the transaction.
- Keep the assistant in scope: off-topic requests go through
  `reject_out_of_scope`, which answers with a fixed text (ADR-0010).
- Do not execute model-generated SQL, shell commands, or arbitrary Python.
- Model-proposed amounts are checked against the figures the person typed
  (`_amount_missing_zeros`): reject, never convert.
- Handle model/runtime timeout and malformed outputs without compromising data integrity.

## Testing

Add tests with isolated database fixtures and predictable configuration. Prioritize:
- authentication and inactive users;
- authorization and ownership isolation;
- service-level invariants;
- migration/schema compatibility;
- API error/status behavior;
- money precision and aggregation.

Do not report tests as passed unless they were actually run.
