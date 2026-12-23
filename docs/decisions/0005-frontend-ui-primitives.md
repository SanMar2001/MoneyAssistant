# ADR-0005: Frontend UI primitives and design system

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Project owner (F2 scope)
- **Relates to:** ADR-0003 (frontend stack), ADR-0004 (auth), F2
- **Partially replaced by:** [ADR-0012](0012-design-system.md), if accepted (proposed 2026-12-23)

## Context

ADR-0003 chose Tailwind CSS with defaults and no component library until a
concrete need appears. F2 requires an accessible app shell, reusable base
components, and loading/empty/error states, and the login page already
contained one-off input and button markup. Adding a UI kit now would introduce
a dependency, its theming system, and its accessibility primitives before the
product has categories or movements screens.

## Decision

1. **Build small local primitives** in `frontend/src/components/` on top of
   Tailwind's default theme. No component library, no headless a11y library, no
   separate token/CSS-variable layer yet.
2. **Components and minimal variants:**
   - `Page`: `<main>` landmark, one `<h1>`, optional description, responsive
     container (`max-w-2xl`, mobile-first padding).
   - `Button`: variants `primary` and `secondary`; defaults to `type="button"`
     so forms must opt into `submit`; disabled/pending styling included.
   - `TextField`: label, optional hint and error wired through
     `htmlFor`/`aria-describedby`/`aria-invalid`.
   - `LoadingState` (`role="status"`, `aria-busy`), `EmptyState` (plain copy),
     `ErrorState` (`role="alert"`).
   - `AppNav` and `LogoutButton` used by the authenticated shell.
3. **Shell:** the private area lives in the `(app)` route group, whose layout
   renders a skip link, `<header>`, labelled `<nav>`, and the logout action.
   `/login` stays outside the shell and keeps its own `<main>`/`<h1>`.
4. **Accessibility conventions:** semantic landmarks, exactly one `<h1>` per
   page via `Page`, skip link to `#main-content`, visible `focus-visible`
   outlines, `aria-current="page"` for the active nav link, and distinct
   loading/error live regions.
5. **Responsive baseline:** mobile-first spacing and wrapping header; verified
   without horizontal overflow at 375px.

## Alternatives considered

- **Component library (MUI, shadcn/ui, Radix-based kit):** faster tables/dialogs
  later, but adds dependency, theming, and generated code before any real need.
  ADR-0003 defers this; revisit when forms, dialogs, or data tables demand it.
- **CSS custom-property token layer:** useful for branding/theming, but Tailwind
  defaults plus a few shared class strings cover F2. Add tokens when a second
  theme or brand palette is required.
- **Keep inline styles per page:** rejected; the login and profile pages already
  drifted into duplicated input/button markup.

## Consequences

- F3/F4 must reuse these primitives and extend variants only when a screen needs
  them; avoid forking new button/input styles.
- Dark mode currently follows `prefers-color-scheme` via Tailwind `dark:`
  variants; there is no theme toggle or persisted preference.
- If focus-ring contrast, custom branding, or richer interactive components
  become requirements, revisit this ADR (tokens and/or a headless library).
- The shell is UX structure only; authorization stays in the backend
  (ADR-0004).
