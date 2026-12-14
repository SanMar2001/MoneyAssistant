# ADR-0003: Frontend stack and scaffold

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** Project owner

## Context

The `frontend/` directory still contained only agent instructions; no framework,
router, language, package manager, styling, or testing tools had been chosen.
Phase F0 of the roadmap requires recording the stack before scaffolding so future
work does not invent competing choices. The backend is a separate FastAPI
service that owns authentication, authorization, validation, and persistence.

The project owner selected **Next.js with the App Router and TypeScript** on
2026-12-11. This ADR records that decision and the minimal tooling needed to
satisfy F0.

## Decision

1. **Framework:** Next.js with the **App Router** and `src/` directory.
2. **Language:** TypeScript.
3. **Package manager:** **npm** with a committed `package-lock.json`. No other
   package manager is initialized.
4. **Styling:** **Tailwind CSS** with default configuration only; no design
   system beyond it.
5. **Linting:** **ESLint** using the Next.js default config.
6. **Testing:** **Vitest** + **React Testing Library** + **jsdom** for unit /
   component tests, run with a non-watch `npm test` script. No E2E framework
   yet; add one when there is a real end-to-end flow to protect.
7. **Component library:** **none yet.** Add one only when a concrete need
   appears (theming, accessibility primitives, data tables, etc.).
8. **Data fetching:** native `fetch` and Server Components for now. No client
   data-caching/state library is introduced in F0.
9. **Authentication / token storage:** **deferred.** The browser auth and token
   storage strategy is not decided here; it will be recorded in the F1 ADR
   (FE-02) with explicit XSS/CSRF consideration. No secrets or tokens are
   stored in F0.

## Alternatives considered

- **Vite + React SPA:** simpler, no server runtime, but the owner chose Next.js
  and server rendering / Server Components give a conventional path for
  authenticated server-side data access and later routing needs.
- **Next.js Pages Router:** mature, but the App Router is the current default
  and is what the owner selected.
- **pnpm:** faster installs, but npm is the default toolchain and avoids adding
  a competing lockfile/package manager for a small project.
- **Heavy UI kits (MUI, shadcn/ui):** speed up forms/tables, but pull in a
  design system and dependency surface that F0 does not need. Deferred until a
  real requirement appears; Tailwind covers the minimal page.

## Consequences

- The repository gains a Node/npm toolchain; `package-lock.json` is the source
  of truth for dependencies.
- `create-next-app` defaults are accepted where they do not conflict with this
  ADR; unused boilerplate assets/styles are removed.
- F0 ships only a minimal accessible home page: no login, API client,
  financial data, or state management.
- F1 must follow the auth/token storage decision recorded in
  [ADR-0004](0004-frontend-auth-and-token-storage.md) before any credential
  handling code is written.
- CI/local must run `npm run lint`, `npm test`, and `npm run build`.

## Implementation status

Scaffolded in `frontend/` with Next.js App Router + TypeScript, Tailwind, ESLint,
and Vitest/RTL/jsdom. Home page is a minimal "early development" placeholder.
Auth, API client, and feature screens remain pending (F1+).
