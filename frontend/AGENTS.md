# Frontend agent instructions

This directory is a Next.js App Router + TypeScript app. The stack is recorded in
[ADR-0003](../docs/decisions/0003-frontend-stack.md). Keep the dependency set
minimal and do not independently introduce competing package managers, UI
libraries, or state/data-fetching libraries.

## Stack

- Next.js (App Router) + React + TypeScript.
- npm with a committed `package-lock.json` (no pnpm/yarn/bun).
- Tailwind CSS with the project tokens in `src/app/globals.css` (ADR-0012);
  see [design-system.md](../docs/design-system.md).
- ESLint via the Next.js default config.
- Vitest + React Testing Library + jsdom for unit/component tests.
- No component library, state library, or E2E framework yet; add one only when a
  real requirement appears.
- Data fetching: native `fetch` / Server Components until a need says otherwise.
- Authentication/token storage is decided in
  [ADR-0004](../docs/decisions/0004-frontend-auth-and-token-storage.md): the
  browser talks only to Next.js, and the backend access token lives in an
  `httpOnly`, `SameSite=Lax` session cookie set by a Route Handler. Do not add
  `localStorage` tokens, client-side token access, or direct browser→FastAPI
  authenticated calls.

## Commands

Run from `frontend/`:

- `npm install` — install dependencies from `package-lock.json`.
- `npm run dev` — start the dev server at http://localhost:3000.
- `npm run build` — production build.
- `npm start` — run the production build.
- `npm run lint` — ESLint.
- `npm test` — run Vitest once (non-watch).
- `npm run test:watch` — Vitest in watch mode.

Run lint, test, and build before finishing. Never claim they passed without
executing them.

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

- Centralize API base URL and request/error handling in a server-only client.
  Use a server-only env var for the backend URL (never `NEXT_PUBLIC_*`).
- Current layout: `src/lib/api/client.ts` (typed backend calls, including
  accounts with balances/history, categories, movements/transfers, budgets and
  recurring movements/generation and `sendAssistantMessage`; calls time out at
  10 s, the assistant chat at 130 s),
  `src/lib/api/account-route.ts`, `src/lib/api/movement-route.ts`,
  `src/lib/api/budget-route.ts` and `src/lib/api/recurring-route.ts` (shared
  route validation/error mapping), `src/lib/api/browser.ts` (same-origin `fetch`
  helper for Client Components, returning parsed success data),
  `src/lib/auth/` (session cookie + `Origin` check), `src/lib/format.ts`
  (COP display formatting: dot thousands and comma decimals),
  `src/app/api/session/` (login/logout Route Handlers),
  `src/app/api/accounts/` (`POST` plus `PATCH`/`DELETE` `[id]`),
  `src/app/api/categories/`, `src/app/api/movements/`,
  `src/app/api/budgets/` and `src/app/api/recurring-movements/` (same-origin
  mutations, including `POST /api/recurring-movements/generate`),
  `src/app/api/assistant/` (`chat` and `actions/[id]/confirm`, with
  `src/lib/api/assistant-route.ts`), `src/app/api/password/` (replaces the cookie),
  `src/app/(app)/` (private route group: shell layout, monthly summary dashboard
  at `/` with selected-month budget progress, `/accounts`, `/categories`,
  `/movements`, `/budgets`, `/recurring-movements`, `/assistant`, `/password`, route
  `loading.tsx`),
  `src/app/login/` (form, outside the shell), `src/components/` (design-system
  primitives), `src/app/(app)/error.tsx`, `src/app/not-found.tsx` and
  `src/proxy.ts` (UX redirect only). Security headers/CSP live in
  `next.config.ts`; CI runs lint/test/build in `.github/workflows/ci.yml` with
  Node 20.
- Base components ([ADR-0005](../docs/decisions/0005-frontend-ui-primitives.md)):
  `Page`, `Button`, `TextField`, `SelectField`, `LoadingState`, `EmptyState`,
  `ErrorState`, `AppNav` and `LogoutButton`. Reuse them instead of forking
  per-screen button/field styles. `Page` owns the page `<main
  id="main-content">` and its single `<h1>`; its `fill` prop keeps the title in place and lets only the content scroll
  (the chat). Keep one `h1` per page and visible
  `focus-visible` styles. No component library.
- Navigation (ADR-0011, phase 1 done): `AppNav` lists Home, Movements, Budgets,
  Accounts and Assistant. `MovementsNav` (same file, rendered by the
  `(app)` layout) links Movements, Recurring and Categories on those three routes.
  Only one link has `aria-current="page"`; the active section uses
  `aria-current="true"`. `PasswordLink` sits next to sign out: `/password` is not a sixth
  destination (ADR-0013).
- Forms shared by create/edit (`/movements`, `/budgets`, `/recurring-movements`):
  leave edit mode only through `resetForm()`. Clearing `editingId` alone keeps the
  old values in a "new" form and creates duplicates.
- Design system ([guide](../docs/design-system.md), ADR-0012): style with
  tokens (`text-muted`, `bg-panel`, `rows`, `link`…), never with `dark:` or raw
  palette colors (`design-tokens.test.ts` enforces it). Monochrome: color only
  for income, expense and errors; soft `shadow-lift` and one-time entrance
  animations, no gradients. The theme lives in the `ma_theme` cookie, read by the
  root layout and changed by `ThemeSelector`. Show movement amounts with `Money`/`MovementIcon` and budget
  progress with `BudgetProgress`. `chat.tsx` holds the presentational assistant
  pieces; state and API calls live in `/assistant`. Assistant replies go through
  `markdown.tsx` (no raw HTML, links or images; keep it that way).
- Language ([ADR-0011 amendment](../docs/decisions/0011-frontend-information-architecture.md)):
  Spanish (default) and English. Every visible or announced text lives in
  `src/lib/i18n/es.ts` and `en.ts` with identical keys; never hardcode copy in a
  component. Use `getMessages()`/`getLocale()` (`i18n/server.ts`) in Server Components
  and `useMessages()`/`useLocale()` (`i18n/client.tsx`) in Client Components. Keep error
  codes, not translated strings, in component state. The choice lives in the `ma_locale`
  cookie, set by `LanguageSelector`. Show dates with `src/lib/dates.ts`. Do not
  translate user data or the brand.
- Mutating/bloated requests from Client Components go through same-origin Route
  Handlers; every state-changing handler validates `Origin` (ADR-0004).
- `/categories` (F3) keeps forms inline: local name validation (trim, 1–100)
  before calling the server, inline two-step delete confirmation (no custom
  modal), `role="alert"` errors, and `router.refresh()` after a successful
  mutation. The server remains authoritative for validation, ownership and
  the 409 duplicate/in-use distinction.
- `/accounts` (B5.1) is server-rendered from the owner-scoped backend; it never
  calculates balances in the browser. Show `opening_balance`/`balance` and
  monthly `by_period` history exactly as returned, mark the default account,
  hide/disable deleting it, use inline two-step delete confirmation, and map
  409 detail to distinct default-account vs account-in-use messages. Account
  creation/rename/opening-balance edits go through same-origin Route Handlers;
  default account deletion is not offered. History selection uses the
  `account` query parameter and the server page re-fetches it.
- `/movements` (F4/B5/B5.1) uses one form that alternates create/edit, native
  labelled selects for type/category/accounts, exact decimal strings for money
  (digits and at most two decimals; never `parseFloat`, never silent rounding),
  dates as `YYYY-MM-DD` without timezone conversion, and an inline two-step
  delete confirmation. Transfers choose a source (`account_id`) and distinct
  destination (`transfer_account_id`), hide/clear category, send
  `category_id: null`, and cannot change type to/from `transfer` on edit;
  income/expense send `transfer_account_id: null`. The backend update schema
  rejects explicit nulls, so the client PATCH body omits the field that does
  not apply to the movement type. Inline account creation was removed; link to
  `/accounts` instead while keeping the account selector and the no-accounts
  empty state link. List/list filters show transfers as `origin → destination`
  with no category and handle nullable `category_id`. `GET /movements/` has no
  filters or pagination, so date, category and type filters run in the client
  over the owner-scoped list; do not add backend filter parameters without a
  backend change and tests. Distinguish an empty list from an empty filter
  result.
- Display money only through `src/lib/format.ts` (`formatAmount`/`formatCop`):
  Colombian COP style with dot thousands, comma decimals and two decimals
  (`1.555.455,00`). API payloads, form inputs and validation keep exact
  dot-decimal strings; never parse or round with `parseFloat`.
- `/` (F5, ADR-0006) reads `GET /movements/summary` server-side for the selected
  month and previous month. Month navigation uses a `month=YYYY-MM` query
  parameter; keep COP amounts as decimal strings and use backend aggregates as
  the financial source of truth. Show empty and failure states distinctly.
- `/budgets` (B6/ADR-0009) reads one month (`month=YYYY-MM`, ADR-0011) of
  owner-scoped budgets, plus categories, server-side
  and shows backend-derived `spent`/`remaining` per category/month without local
  recalculation. Mutations go through `POST /api/budgets` and
  `PATCH`/`DELETE /api/budgets/[id]`; local validation covers UUIDs, `YYYY-MM`
  month, positive exact amounts (max two decimals), two-step delete
  confirmation, 409 duplicate mapping and 401 expiry redirect. `/` shows the
  selected month's budgets and every account's current balance from backend values
  (never add balances up) and isolates each section's load errors from summary data.
  It also announces how many recurring movements are due (`GET /recurring-movements/due`)
  with a link; generating stays an explicit action on `/recurring-movements`.
- `/recurring-movements` (B6/ADR-0009) reads templates, categories and accounts
  server-side; one form alternates create/edit, keeps `type` and `start_date`
  immutable on edit (PATCH omits them), sends blank optional description/end
  date as null, validates exact amounts/dates locally and confirms deactivation
  in two steps. `POST /api/recurring-movements/generate` is only triggered by an
  explicit button and reports the returned `generated_count`; never generate on
  page load. Mutations use same-origin Route Handlers with `Origin`/cookie
  checks and backend error mapping.
- `/assistant` (F6/ADR-0010/ADR-0011) keeps the conversation in component memory
  only. `src/lib/assistant.ts` trims the resent history (40 messages of 4,000
  characters, last one from the user). Build the proposal card from `action` and
  `arguments`, never from the backend `summary`; show every value that would be
  written and offer no confirm button for unresolved names or unknown
  actions/fields. Only the confirm button writes. Uncertain confirmations are
  retryable (409 is success). The page must not swap the chat for an error screen,
  because `router.refresh()` runs mid-conversation.
- Define typed request/response contracts and keep them synchronized with backend schemas.
- Handle 401/403 distinctly; do not treat authorization failure as an empty dataset.
- Do not rely on frontend route guards as access control.
- Never render untrusted model output as executable HTML.

## Quality

Add tests for important form validation, rendering states, and user flows.
Test roles, labels and state announcements with RTL; do not assert Tailwind
classes. Tests render in Spanish by default; import Testing Library from
`@/test/english` to assert the English copy. Keep this file updated as the implementation grows.
