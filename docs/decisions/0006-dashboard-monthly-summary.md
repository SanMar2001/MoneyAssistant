# ADR-0006: Monthly dashboard and month navigation

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Project owner
- **Relates to:** B4, F5, ADR-0002

## Context

The backend already exposes owner-scoped movement summaries, including totals
by type, category, and month. The frontend has no dashboard yet. F5 needs a
small, defined scope that uses these summaries as the source of truth.

## Decision

1. The authenticated home page becomes a financial dashboard instead of a
   profile-details page.
2. The dashboard shows the selected month's income, expenses, net balance,
   breakdown by category, and comparison with the previous month.
3. The current month is selected by default. The user can navigate to another
   month; this month selection is the dashboard's only period control.
4. The dashboard displays COP, follows ADR-0002, and obtains all financial
   totals from `GET /movements/summary`. It does not calculate or persist a
   separate balance in the frontend.
5. Loading, empty, and error states remain distinct. Authentication and
   owner-scoping follow the existing frontend BFF and backend rules.

## Alternatives considered

- A configurable dashboard with arbitrary date ranges and widgets: deferred;
  the first version needs only month navigation.
- A minimal balance-only screen: rejected because it hides the income,
  expense, and category context already supported by B4.
- Calculating totals from the movement list in the browser: rejected; the
  backend summary endpoint is the authoritative aggregation.

## Consequences

- The selected and previous months are loaded with separate date-bounded calls
  to the existing summary endpoint so each category breakdown matches its
  month.
- The UI must handle months with no movements without presenting them as
  authorization or network errors.
- The decision defines product scope; implementation and validation status is
  recorded below.

## Implementation status

Implemented at `/` in the Next.js app. The server component requests the
selected month and previous month from `GET /movements/summary`; the page
preserves COP decimal strings, month navigation, comparison, category totals,
and distinct empty/error states. `npm run lint` and `npm run build` passed on
2026-12-14. The project owner visually verified December/November data and
month navigation against an isolated E2E database on 2026-12-14. F5-specific
automated tests were added in `frontend/src/app/(app)/page.test.tsx` and passed
with `npm test` (112 tests), `npm run lint` and `npm run build` on 2026-12-17.
