# ADR-0004: Frontend authentication and token storage (FE-02)

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Project owner
- **Relates to:** ADR-0003 (frontend stack), FE-02, F1

## Context

ADR-0003 deferred browser authentication and token storage to this ADR and
required an explicit XSS/CSRF consideration before any credential-handling code
is written.

Current backend facts (`/auth/login`, `core/security.py`, `core/config.py`):

- Login returns a stateless Bearer JWT in the JSON body with only `sub` and
  `exp`; it expires after `JWT_ACCESS_TOKEN_EXPIRE_MINUTES`.
- There is no refresh token, no server-side session store, no revocation, no
  cookie issuance, and no CSRF mechanism.
- The JWT is validated by the backend on every request; role is resolved from
  the database.
- CORS currently allows `http://localhost:3000`.

Frontend facts:

- Next.js 16.5 App Router + React 19 + TypeScript, native `fetch`, no state or
  data-fetching library (ADR-0003).
- Next 16 exposes async `cookies()` from `next/headers`, Route Handlers, and the
  `proxy.ts` convention (renamed from `middleware.ts`).

The project owner chose **Option A: a Backend-for-Frontend (BFF) with the
access token stored in an `httpOnly` cookie**. The browser never receives or
reads the token.

## Decision

1. **The browser talks only to Next.js.** Server Components, Server Functions,
   and Route Handlers under `app/api/**` are the only code that calls the
   FastAPI backend. The backend base URL comes from a **server-only** env var
   (for example `API_BASE_URL`, never `NEXT_PUBLIC_*`).

2. **Access token storage:** the JWT returned by `POST /auth/login` is stored in
   a cookie with:
   - `httpOnly: true`
   - `secure: true` in production (false only for local `http://` development)
   - `sameSite: "lax"`
   - `path: "/"`
   - no `maxAge`/`expires`: a session cookie. The token's own `exp` remains the
     real session limit; a backend `401` ends the session.
   - a non-secret name such as `ma_access_token`.

3. **Login flow:** a same-origin Next Route Handler (e.g. `POST /api/session`)
   forwards credentials to FastAPI `/auth/login`, receives the token, sets the
   cookie, and returns only non-secret session data (e.g. success/profile).
   The token is never in the response body and never in client JS.

4. **Logout:** a same-origin Route Handler deletes the cookie. Because the JWT
   is stateless, logout is client-side only: the token remains valid until
   `exp` if it was already stolen. This is accepted for now and documented as a
   limitation.

5. **Reads:** Server Components read the cookie and call the backend through a
   single server-only API client module that injects
   `Authorization: Bearer <token>`. Client Components never fetch the backend
   directly.

6. **Mutations from Client Components:** they call same-origin Next Route
   Handlers under `app/api/**`, which validate the request, inject the Bearer
   token server-side, call FastAPI, and translate the response. The token is
   never exposed to the browser.

7. **CSRF protection (because auth is a cookie):**
   - `SameSite=Lax` blocks cross-site subresource POST/PATCH/DELETE requests
     that carry the cookie.
   - Every state-changing Next Route Handler (including login and logout)
     verifies that `Origin` matches the app's own origin (and may additionally
     require `Sec-Fetch-Site: same-origin`) before acting; mismatches return
     `403`.
   - No CSRF-token library is introduced in F1. If a same-site subdomain threat
     or cross-site deployment appears, a double-submit token becomes a follow-up
     decision.

8. **Route protection:** `proxy.ts` checks only for cookie presence on
   authenticated app routes and redirects to `/login` for UX. It is **not** an
   authorization boundary; the backend enforces authentication and ownership on
   every request. `proxy.ts` makes no role decisions.

9. **Expiry and `401`/`403` handling:** there is no refresh token in F1. When
   the backend returns `401`, the server-side client deletes the cookie and the
   UI routes to login. Users re-authenticate when the token expires. `403` is
   surfaced as an authorization error, never as an empty dataset. Extending the
   token lifetime or adding refresh tokens is a separate backend decision.

10. **Deployment assumption:** the frontend and its Route Handlers are served
    from one origin (or same registrable domain) over HTTPS in production. If
    the app is ever split across truly cross-site origins, this ADR must be
    revisited.

## Alternatives considered

- **Option B — Bearer token in memory + refresh token in an `httpOnly` cookie:**
  stronger session longevity and the access token stays out of persistent
  storage, but it requires adding refresh-token issuance, rotation, revocation,
  and storage to the backend. Deferred; it can extend this design later without
  changing the browser-facing contract much.
- **Option C — Bearer token in `localStorage`, browser calls FastAPI directly:**
  simplest, but any XSS can read a full, persistent session token. Rejected for
  financial data.
- **Backend sets its own `httpOnly` cookie directly:** avoids the Next proxy for
  login, but introduces cross-origin cookie/CORS-credentials handling and CSRF
  across two origins, and couples the backend to browser session concerns. Not
  chosen.

## Consequences

- No new dependencies: the design uses Next built-ins (`cookies()`, Route
  Handlers, `proxy.ts`) and native `fetch`.
- F1 must add: a server-only API client, session Route Handlers, the `proxy.ts`
  redirect, and typed contracts mirroring backend schemas.
- The browser no longer needs CORS to call the backend; CORS remains relevant
  only for non-browser clients and local tooling.
- `Secure` cookies require HTTPS in production; local development stays on
  `http://localhost`.
- XSS impact is reduced (token unreadable) but not eliminated: injected
  same-origin script could still act as the user. CSP and broader XSS hardening
  remain in F7.
- Stateless logout and no revocation are explicit limitations of F1.

## Security checklist (XSS / CSRF)

- [x] Token unreadable by JavaScript (`httpOnly`).
- [x] Token not placed in `localStorage`/`sessionStorage` or client bundles.
- [x] Cookie restricted by `SameSite=Lax`, `Path=/`, and `Secure` in production.
- [x] Mutating Route Handlers require a same-origin `Origin` check.
- [x] Backend remains the authorization authority; `proxy.ts` is UX only.
- [x] `401` and `403` are handled distinctly.
- [x] F7 (2026-12-17): baseline CSP and security headers in `next.config.ts`; strict nonce-based CSP remains a future improvement because Next.js inline bootstrap scripts still require `'unsafe-inline'`.
- [x] Changing or resetting a password revokes every earlier token ([ADR-0013](0013-password-change-and-admin-protection.md), 2026-12-24).
- [ ] Refresh/revocation on logout and CSRF double-submit token (deferred; new ADR).

## Implementation status

Accepted 2026-12-14 with options **1A** (session cookie), **2B** (`SameSite=Lax`
plus origin check), and **3A** (cookie-delete logout with stateless JWT
limitation).

Implemented in F1 (2026-12-14):

- `frontend/src/lib/api/` — server-only typed client with `API_BASE_URL` and
  distinct 401/403/timeout/network errors.
- `frontend/src/lib/auth/` — cookie helpers (`ma_access_token`, `httpOnly`,
  `SameSite=Lax`, `Path=/`, `Secure` in production, no `maxAge`) and the
  same-origin check.
- `POST /api/session` (login) and `DELETE /api/session` (logout) validate
  `Origin`; the login response never contains the token.
- `/login` form and the private `/` page; a backend 401 clears the cookie via
  `GET /api/session/expired` and returns to `/login`, while 403 is shown as an
  authorization error.
- `frontend/src/proxy.ts` redirects unauthenticated routes for UX only.

Known limitation remains: logout does not revoke the stateless JWT. The manual
browser login→profile→logout check against a real backend is still pending;
automated lint, Vitest and production build pass.
