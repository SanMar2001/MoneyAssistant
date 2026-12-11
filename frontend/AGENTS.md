# Frontend agent instructions (planned workspace)

This directory contains only these instructions; no frontend implementation exists yet. They define constraints for initializing it, not an assertion that a frontend stack already exists.

## Before scaffolding

Confirm with the project owner or inspect an accepted decision record for:
- framework (Next.js has been discussed, not committed);
- App Router vs Pages Router;
- TypeScript;
- package manager and lockfile;
- styling and component system;
- client/server data-fetching conventions;
- authentication and session strategy;
- testing and linting tools.

Do not independently introduce competing package managers or UI libraries.

## Responsibilities

- Present financial records and summaries clearly and accessibly.
- Treat backend responses as authoritative; never calculate or invent persisted balances as if they were server truth.
- Keep validation for user experience in the UI, but rely on backend validation for security and correctness.
- Avoid storing sensitive financial data or long-lived credentials in browser persistence without an explicit security decision.
- Do not place JWT secrets, database credentials, or model-provider secrets in client bundles.
- Do not call Ollama directly from a browser if it would expose the local inference endpoint or bypass backend authorization. Prefer a backend-mediated assistant API.
- Provide clear loading, empty, error, and confirmation states, especially for financial mutations.
- Require confirmation for destructive or ambiguous actions.
- Use accessible labels, keyboard navigation, semantic HTML, and responsive layouts.

## API integration

- Centralize API base URL and request/error handling.
- Define typed request/response contracts and keep them synchronized with backend schemas.
- Handle 401/403 distinctly; do not treat authorization failure as an empty dataset.
- Do not rely on frontend route guards as access control.
- Never render untrusted model output as executable HTML.

## Quality

Once the stack is selected, document the actual install/dev/test/lint/build commands here. Add tests for important form validation, rendering states, and user flows. Keep this file updated as the implementation grows.
