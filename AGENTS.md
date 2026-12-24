# Repository instructions for coding agents

These instructions apply repository-wide. Read the nearest scoped `AGENTS.md` before editing a subsystem.

## Ground truth and honesty

- Inspect the code and configuration before changing or documenting behavior.
- Distinguish **implemented**, **planned**, and **proposed**. Do not present roadmap items as working features.
- `frontend/` is a Next.js App Router + TypeScript app (F0–F7 implemented, including the `/assistant` screen; see `docs/decisions/0003-frontend-stack.md`). BFF auth/token storage (ADR-0004), shell/base design system (ADR-0005), categories UI, movements UI, accounts/transfers UI, the monthly dashboard scope (ADR-0006), and budgets/recurring movements UI with dashboard budget integration (ADR-0009) are implemented; client-state approach remains undecided. Keep implementation and validation status current in `docs/status.md`.
- The assistant runs against a local OpenAI-compatible model configured only in the backend (ADR-0010); it is not tied to Ollama and no cloud provider is wired in.
- Category and Movement are owner-scoped in the backend; preserve that ownership filter in every read/write.

## Repository boundaries

- `backend/`: Python API, persistence, authentication, migrations, and domain services. Follow `backend/AGENTS.md`.
- `frontend/`: Next.js App Router + TypeScript app (BFF auth, shell/design primitives, categories, movements, accounts/transfers, budgets, recurring movements, and monthly dashboard). Follow `frontend/AGENTS.md`; confirm undecided product/security choices before implementing them.
- `docs/architecture.md`: record current architecture and accepted decisions; label proposals clearly.

## General engineering rules

1. Prefer small, focused changes over broad rewrites.
2. Preserve existing conventions unless the task explicitly calls for a change.
3. Do not add dependencies without explaining why they are needed and updating the relevant lockfile.
4. Do not commit secrets, real `.env` files, personal data, credentials, tokens, or database dumps.
5. Never weaken authentication or authorization to make a test/demo pass.
6. Validate all external input. Do not trust client-side checks or LLM-generated arguments.
7. Keep HTTP concerns in API/router code, business rules in services/domain code, persistence in models/repositories as the project evolves, and configuration in `core`.
8. Do not let an LLM generate or execute arbitrary SQL. AI actions must call explicitly exposed, validated backend tools/services.
9. Financial data must be scoped to the authenticated owner. Do not implement cross-user reads/writes or global listing endpoints for private data.
10. Avoid floats for money in domain/API design; keep the deliberate decimal/fixed-precision representation and document currency/rounding rules. `Movement.amount` is `NUMERIC(14,2)`/`Decimal` and is serialized as an exact string.
11. Add or update tests for behavior changes, especially authentication, authorization, ownership, amounts, and migration behavior.
12. Update README/architecture docs if setup, routes, data model, dependencies, or architecture change.

## Before making changes

- Check `git status` and avoid overwriting user work.
- Inspect relevant files, tests, migration history, and configuration.
- Identify whether the task changes an existing behavior or introduces a planned feature.
- If a security/domain decision is unresolved, state the assumption or ask rather than inventing a product rule.

## Before finishing

- Run focused tests and relevant lint/type checks available in the affected workspace.
- Report commands run and any that could not be run.
- Summarize important files changed, migrations required, assumptions, and residual risks.
- Never claim tests passed if they were not executed.

## Git and migrations

- Do not rewrite shared history or force-push unless explicitly requested.
- Do not edit an already-applied Alembic migration to change schema history; create a new revision.
- Review generated migration scripts manually, including enum handling, constraints, indexes, downgrade behavior, and data preservation.
- Do not run destructive database commands or drop user data without explicit confirmation.
