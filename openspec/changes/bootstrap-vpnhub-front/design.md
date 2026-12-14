# Design

## Context

See [proposal.md](./proposal.md) for motivation and capability overview.

The repository `/home/fomm/projetos/neog/vpnhub-front` is greenfield and must serve as the standalone frontend for `/home/fomm/projetos/neog/vpnhub-api` (OpenAPI 3.1, Huma v2, two-zone authentication, RFC 9457 `application/problem+json` errors, SMTP email verification links formatted as `<VPNHUB_PUBLIC_URL>/verify?token=<token>`). Visual tokens, typography (`@fontsource/plus-jakarta-sans`, `@fontsource/schibsted-grotesk`, `@fontsource/spline-sans-mono`, `material-symbols`), and UI components will be ported and evolved from `/home/fomm/projetos/neog/vpners/web`.

## Goals / Non-Goals

**Goals:**
- Single-repository TypeScript codebase (React 19 + Vite SPA + thin Node.js/TypeScript BFF) with unified typechecking, linting/testing, and multi-stage Alpine Docker build.
- Zero browser storage of secrets (`account_session` Bearer token and `api_secret` never touch `localStorage`, `sessionStorage`, or readable `document.cookie`).
- Strict OpenAPI 3.1 contract alignment via `openapi-typescript` + `openapi-fetch` (`npm run api:types`).
- Unbuffered, client-cancellable SSE log streaming through the BFF for `GET /api/v1/vpns/{id}/logs`.
- Seamless History API routing so SMTP links (`/verify?token=...`) work natively without hash-route hacks.
- Complete migration and adaptation of all `vpners/web` operational screens plus new Zone 0/1/2 onboarding and key-pairing screens.

**Non-Goals:**
- Adding a database or Redis instance to `vpnhub-front` (all domain state lives in `vpnhub-api`).
- Modifying `vpnhub-api` or `vpners/web`.
- Implementing OAuth2/OIDC SSO or custom RBAC logic outside what `vpnhub-api` exposes.

## Decisions

### 1. BFF Stack: Node.js 22 LTS + TypeScript + Hono (`@hono/node-server`)

**Decision:** Build the thin BFF in TypeScript using **Hono** (`hono` + `@hono/node-server`) compiled with `tsc`/`tsup` (or `tsx` in dev) inside the same repository as the Vite React SPA.

**Rationale:**
- **Native Web Standards Streaming**: Hono uses standard Web `Request`, `Response`, `ReadableStream`, and `AbortSignal`, making upstream `fetch()` proxying and unbuffered SSE streaming (`GET /api/v1/vpns/{id}/logs`) clean and directly cancellable when the client disconnects.
- **Single Runtime & Toolchain**: Sharing TypeScript, `package.json`, Vitest, and a single `node:22-alpine` Docker image avoids maintaining a dual Go+Node build pipeline for a thin proxy layer.
- **Minimal Overhead**: Hono has zero heavy dependencies and built-in signed/cookie helpers and static file serving (`@hono/node-server/serve-static`).

**Alternatives Considered:**
- *Go BFF*: Small binary and familiar from `vpnhub-api`, but adds a second language/toolchain (`go.mod`, dual test suites, dual CI setup) for ~400 lines of proxy/session logic.
- *Express / Fastify*: Viable, though Express lacks native Web Fetch streaming ergonomics and Fastify adds more plugin ceremony for a thin BFF.

### 2. Session & Cookie Management: Opaque Server-Side In-Memory Store + `HttpOnly` Cookie

**Decision:** Store Zone 1 and Zone 2 credentials strictly in BFF server memory (`Map<sessionId, BffSession>` with sliding/absolute TTL and periodic expired-entry pruning) keyed by an **opaque, cryptographically random 32-byte session ID** (`crypto.randomBytes(32).toString("base64url")`) delivered via a single `HttpOnly` cookie (`vpnhub_bff_session`, configurable via `BFF_COOKIE_NAME`).

**Server-Side Session Record:**
```ts
interface BffSession {
  id: string;
  createdAt: number;
  lastAccessAt: number;
  expiresAt: number;
  z1?: {
    token: string;      // Zone 1 Bearer token
    expiresAt?: string; // ISO-8601 from /api/v1/account/login
  };
  z2?: {
    keyId: string;      // X-API-Key
    keySecret: string;  // X-API-Secret
  };
}
```

**Cookie Attributes & Security:**
- `HttpOnly`: always `true` (inaccessible to browser JS).
- `SameSite`: `Lax` (protects state-changing POST/PUT/PATCH/DELETE calls from cross-site CSRF while allowing top-level GET navigations from SMTP `/verify?token=...` links).
- `Secure`: `true` by default; disabled only when `BFF_COOKIE_SECURE=false` for local HTTP development.
- `Path`: `/`.
- `Max-Age`: configurable via `BFF_SESSION_TTL_SECONDS` (default `604800` = 7 days), refreshed on activity and matched by the in-memory store TTL.
- **Session Fixation Protection**: `POST /bff/auth/login` rotates to a fresh opaque session ID and deletes any prior session entry.
- **Zero Secret Material in Cookies or Env**: No `BFF_SESSION_SECRET` env var is required; neither Zone 1 tokens nor Zone 2 API secrets ever leave BFF RAM (not even encrypted in a cookie).
- **Immediate Revocation & Memory Cleanup**: Logout deletes the entry from the `Map`, calls upstream `POST /api/v1/account/logout` (best-effort), and clears the cookie (`Max-Age=0`). A lightweight periodic sweep (e.g., every 5 minutes, unref'd timer) evicts expired sessions.

**Rationale:**
- **Zero Configuration & Zero External State**: No `BFF_SESSION_SECRET`, Redis, or SQLite required for single-instance deployment.
- **Strictest Secret Isolation**: Credentials stay exclusively in server memory; the browser cookie is a meaningless random identifier.
- **Instant Invalidation**: Clearing `z1`, `z2`, or the full session takes effect immediately in server memory.

**Alternatives Considered:**
- *AES-256-GCM encrypted stateless cookie*: Survives container restarts and multi-replica deploys without Redis, but requires managing `BFF_SESSION_SECRET` and carries encrypted credentials over every request; unnecessary for a long-running single-container BFF.

### 3. BFF Route Architecture & Zone Classification

| Route | Zone | Behavior |
|---|---|---|
| `GET /healthz` | Public | Returns `{ status: "ok", service: "vpnhub-front" }` (HTTP `200`). |
| `GET /bff/session` | BFF | Looks up opaque session ID in the in-memory store and returns `{ zone1: boolean, zone1_expires_at?: string, zone2: boolean, zone2_key_id?: string }`. Never returns tokens or secrets. |
| `POST /bff/auth/login` | BFF -> Z0 | Proxies `{ login, password }` to `POST /api/v1/account/login`, rotates to a fresh opaque session ID storing `token` + `expires_at` in `z1` (clearing any stale `z2` from a prior user), sets the `HttpOnly` cookie, and returns `{ user, expires_at, bootstrap_warning }`. |
| `POST /bff/auth/connect-key` | BFF -> Z2 | Accepts `{ api_key, api_secret }`, calls upstream `GET /api/v1/whoami` with those headers. On `200`, creates or updates the in-memory session with `z2` (preserving `z1`), ensures the `HttpOnly` cookie is set, and returns the `whoami` payload. On failure, forwards upstream status/error without mutating session state. |
| `POST /bff/auth/create-and-connect-key` | BFF -> Z1+Z2 | Requires `z1`. Calls upstream `POST /api/v1/account/keys` (`{ name, expires_at? }`) with `Bearer`. On `200`/`201`, stores returned `api_key` + `api_secret` in `z2` of the in-memory session, calls `GET /api/v1/whoami` to hydrate operator state, and returns `{ key, api_key, api_secret, whoami }` so the UI renders the standard one-time secret modal (same modal used for all users) before entering the operational panel. |
| `POST /bff/auth/disconnect-key` | BFF | Removes `z2` from the in-memory session (keeping `z1` if present; deleting the session and expiring the cookie if neither remains), returns `204`. |
| `POST /bff/auth/logout` | BFF -> Z1 | If `z1` exists, calls upstream `POST /api/v1/account/logout` (best-effort, ignoring upstream 401/network errors), deletes the session from memory, expires cookie (`Max-Age=0`), returns `204`. |
| `GET /api/v1/vpns/:id/logs` | Z2 SSE | Requires `z2`. Opens upstream `fetch()` with `X-API-Key`, `X-API-Secret`, and `Accept: text/event-stream`, preserving query params (`source`, `tail`, `follow`). Pipes response body unbuffered with `Cache-Control: no-cache`, `X-Accel-Buffering: no`. Hooks `AbortController` to incoming request abort / socket `close` to immediately terminate upstream tailing. |
| `ALL /api/v1/onboarding/*` | Z0 | Transparent proxy to `VPNHUB_API_URL` without auth headers. |
| `ALL /api/v1/account/*` | Z1 | Rejects `login`/`logout` (or routes through BFF handlers); for `/me`, `/password`, `/keys`, `/keys/:id`, requires `z1` and injects `Authorization: Bearer <token>`. On upstream `401`, clears `z1` from the in-memory session. If `DELETE /api/v1/account/keys/:id` succeeds and the deleted key matches active `z2`, clears `z2` cleanly. |
| `ALL /api/v1/*` (all others) | Z2 | Requires `z2`; injects `X-API-Key` and `X-API-Secret`. On upstream `401`, clears `z2` from the in-memory session and returns `401` (`application/problem+json` with `X-VPNHUB-Auth-Zone: zone2` header so client knows which zone expired). |
| `GET /*` (non-`/api/*`, non-`/bff/*`) | Static | Serves files from `dist/` (immutable cache headers for `/assets/*`), falling back to `dist/index.html` for History API routes (`/dashboard`, `/verify`, etc.). |

**Local Development Proxy Flow:**
- `npm run dev` runs **two concurrent processes** (via `concurrently` or lightweight Node script):
  1. BFF (`tsx watch server/index.ts`) on `http://127.0.0.1:3001` (`BFF_COOKIE_SECURE=false`, `VPNHUB_API_URL=http://127.0.0.1:8080`).
  2. Vite dev server on `http://127.0.0.1:5173`, proxying `/api`, `/bff`, and `/healthz` to `http://127.0.0.1:3001` (with `ws: false`, SSE streaming compatible).
- Because Vite proxies `/api` and `/bff` to the local BFF on the same origin (`localhost:5173`), `HttpOnly; SameSite=Lax` cookies work identically in dev and production without CORS headaches!

### 4. Proposed Folder Structure

```text
vpnhub-front/
├── .github/
│   └── workflows/
│       └── ci-release.yml          # typecheck, test, build + multi-arch GHCR publish
├── openapi/
│   └── openapi.yaml                # Exported OpenAPI 3.1 spec from vpnhub-api
├── server/                         # Thin Node.js/TypeScript BFF
│   ├── index.ts                    # Entrypoint: config load, HTTP server startup, graceful shutdown
│   ├── app.ts                      # Hono app factory (injectable for Vitest supertest/fetch tests)
│   ├── config.ts                   # Env parsing & validation (VPNHUB_API_URL, BFF_PORT, BFF_SESSION_TTL_SECONDS, etc.)
│   ├── session.ts                  # Opaque in-memory session store (TTL + pruning) + HttpOnly cookie helpers
│   ├── zones.ts                    # Route -> Zone 0 / Zone 1 / Zone 2 classifier
│   ├── routes/
│   │   ├── auth.ts                 # /bff/session, /bff/auth/{login,connect-key,create-and-connect-key,disconnect-key,logout}
│   │   ├── proxy.ts                # /api/v1/* reverse proxy + header injection + 401 zone invalidation
│   │   └── sse.ts                  # /api/v1/vpns/:id/logs SSE streaming proxy with AbortController
│   └── __tests__/
│       ├── session.test.ts         # Opaque session CRUD, TTL expiry, rotation, cookie flags
│       ├── proxy.test.ts           # Zone 0/1/2 header injection, 401 handling, auth flows
│       └── sse.test.ts             # SSE chunk forwarding + upstream abort on client disconnect
├── src/                            # React 19 + Vite + Tailwind CSS v4 SPA
│   ├── main.tsx                    # Entrypoint + theme-init
│   ├── theme-init.ts               # Dark/light class bootstrap (ported from vpners/web)
│   ├── styles.css                  # Tailwind v4 + @fontsource/* + material-symbols + design tokens
│   ├── App.tsx                     # Root auth-state machine (Z0 / Z1 / Z2) + History API router
│   ├── router.tsx                  # Lightweight History API router (/dashboard, /verify?token=..., legacy # redirect)
│   ├── api/
│   │   ├── schema.d.ts             # Generated by `npm run api:types` (openapi-typescript)
│   │   ├── client.ts               # openapi-fetch client + BFF auth helpers + RFC 9457 error parser + sessionEvents
│   │   └── __tests__/
│   │       └── client.test.ts      # Problem Details error parsing & 401 zone event tests
│   ├── context/
│   │   └── app-context.tsx         # Session state (zone1, zone2, whoami, accountMe, onboardingConfig), toast, usePoll
│   ├── lib/
│   │   └── format.ts               # Date, bps, duration, initials formatters (ported from vpners/web)
│   ├── components/
│   │   ├── ui.tsx                  # Design system primitives (ported from vpners/web)
│   │   ├── AuthShell.tsx           # Branded auth layout with org info + bootstrap_warning banner
│   │   ├── BootstrapBanner.tsx     # Persistent operational banner when bootstrap_warning === true
│   │   ├── Layout.tsx              # Sidebar/top layout with RBAC gating, Zone 2 key badge, MFA & Bootstrap banners
│   │   ├── MFABanner.tsx           # Forti SAML MFA banner (ported)
│   │   ├── ApiKeyManager.tsx       # Reusable Zone 1 3-key list, create modal, one-time secret reveal, revoke
│   │   ├── PasswordForm.tsx        # Zone 1 password update form (/api/v1/account/password)
│   │   ├── PermToggle.tsx          # RBAC permission toggles (ported)
│   │   ├── ThemeToggle.tsx         # Light/dark toggle (ported)
│   │   ├── TrafficChart.tsx        # RX/TX chart (ported)
│   │   ├── TunnelEditor.tsx        # Superadmin tunnel CRUD editor (ported & typed)
│   │   ├── TunnelImport.tsx        # Server-side batch import modal (POST /api/v1/tunnels/import)
│   │   ├── LiveConsole.tsx         # SSE log viewer (ported for /api/v1/vpns/{id}/logs)
│   │   ├── VPNCard.tsx             # VPN status card (ported)
│   │   └── useVPNActions.tsx       # Lifecycle action confirmation hook (ported)
│   └── pages/
│       ├── Login.tsx               # Zone 0 login + optional self-signup link + direct Zone 2 API key tab
│       ├── Signup.tsx              # Zone 0 self-signup (gated by self_signup_enabled) + resend verification
│       ├── Verify.tsx              # Zone 0 /verify?token=... (signup confirm + invite password/username setup)
│       ├── ConnectKey.tsx          # Zone 1 -> Zone 2 pairing gate (create-and-connect OR paste existing pair + Account tab)
│       ├── Dashboard.tsx           # Ported & adapted to OpenAPI types
│       ├── Tunnels.tsx             # Ported & adapted (VpnSecretsOutBody + server-side batch import)
│       ├── Logs.tsx                # Ported & adapted (SSE via BFF + /api/v1/events)
│       ├── Profiles.tsx            # Ported & adapted (/api/v1/profiles*)
│       ├── Users.tsx               # Evolved (SMTP invite, pending invitations list/cancel, revoke user keys)
│       ├── Settings.tsx            # Evolved (allowed_email_domains, account_session_ttl_hours/sliding, smtp-test)
│       ├── Account.tsx             # Unified Zone 1 profile/password/3-keys + Zone 2 active key & RBAC summary
│       └── NotFound.tsx            # Ported 404 / unauthorized view
├── index.html
├── package.json
├── tsconfig.json                   # Frontend TS config
├── tsconfig.server.json            # BFF TS config (outputs dist-server/)
├── vite.config.ts                  # Vite + React + Tailwind v4 + dev proxy to BFF
├── vitest.config.ts
├── Dockerfile                      # Multi-stage node:22-alpine build + non-root runtime
├── .dockerignore
├── .env.example
├── compose.example.yaml
└── README.md
```

### 5. Screen & Component Migration Plan (`vpners/web` -> `vpnhub-front`)

| Screen / Component | Origin in `vpners/web` | Migration Strategy & Contract Deltas |
|---|---|---|
| **Design System** (`styles.css`, `ui.tsx`, `theme-init.ts`, `format.ts`) | Direct port | Keep exact Tailwind v4 `@theme` tokens (`light-*`, `dark-*`, `success`, `warning`, chart colors), `@fontsource/*`, `material-symbols`, and component APIs (`Card`, `Button`, `Chip`, `Modal`, `Field`, `Alert`, etc.). |
| **Routing** (`App.tsx`, `router.tsx`) | Evolved from `useHashRoute` | Switch to History API paths (`/dashboard`, `/tuneis`, `/tuneis/:id`, `/logs`, `/perfis`, `/usuarios`, `/configuracoes`, `/conta`, `/login`, `/signup`, `/verify`, `/connect`) so email links `/verify?token=...` work seamlessly; redirect any legacy `#/...` hash to the matching pathname. |
| **Zone 0 Public** (`Login`, `Signup`, `Verify`, `AuthShell`) | `Login.tsx` replaced/expanded | Load `GET /api/v1/onboarding/config` on mount for `org_name`, `org_subtitle`, `bootstrap_warning`, and `self_signup_enabled`. `Login` offers Account Login (Zone 1) and a secondary "Conectar com API Key" tab (direct Zone 2). `Signup` only renders when `self_signup_enabled === true` and supports `POST /api/v1/onboarding/resend`. `Verify` reads `?token=` and supports both signup confirmation and invitation password/username setup (automatically expanding invite fields if the user toggles "Aceitar convite" or if the API indicates password/username is required without consuming the token). |
| **Zone 1 -> Zone 2 Gate** (`ConnectKey`, `ApiKeyManager`) | New | Shown when `zone1 === true && zone2 === false` (unless user navigates to `/conta`). Allows 1-click "Criar e conectar chave" (`POST /bff/auth/create-and-connect-key`, displaying one-time `api_key` + `api_secret` modal before entering panel) or pasting an existing pair (`POST /bff/auth/connect-key`), plus viewing/revoking existing keys if the 3-key limit is reached. |
| **Shell & Banners** (`Layout`, `BootstrapBanner`, `MFABanner`) | Ported + evolved | Hydrate from `GET /api/v1/whoami`. Render persistent `BootstrapBanner` whenever `whoami.bootstrap_warning === true` (with shortcut to `/usuarios`). Keep sidebar counts polling, `MFABanner` polling (`GET /api/v1/mfa`), and footer actions for Zone 2 disconnect ("Trocar chave") and full logout. |
| **Dashboard** | Ported | Adapt to generated OpenAPI types (`DashboardOutBody`, `VpnView`, `Event`). Preserve period selector, `TrafficChart`, `VPNCard`, `POST /api/v1/inventory/sync`, and recent events list. |
| **Tunnels** (`Tunnels`, `TunnelEditor`, `TunnelImport`, `useVPNActions`) | Ported + adapted | 1) Update secret reveal rendering to match `VpnSecretsOutBody` (`gateway`, `endpoints` map, `wg_public_keys` map). 2) Replace client-side loop import in `TunnelImport` with single server-side `POST /api/v1/tunnels/import` (`BatchImportInputBody` -> `BatchImportOutBody.results[]`). |
| **Logs** (`Logs`, `LiveConsole`) | Ported + adapted | Use `/api/v1/vpns/{id}/logs/sources` and native `EventSource("/api/v1/vpns/${id}/logs?...")` (same-origin `HttpOnly` cookie is automatically sent by browser, and BFF injects Zone 2 headers and cancels upstream on `es.close()`). |
| **Profiles** | Ported | Adapt types to `Profile` / `ListProfilesOutBody` (`/api/v1/profiles*`). |
| **Users** | Evolved significantly | Replace direct password-based user creation with SMTP invitation form (`POST /api/v1/users/invite`). Add "Convites pendentes" section (`GET /api/v1/users/invitations` + cancel via `DELETE /api/v1/users/invitations/{id}`). Add "Revogar chaves API" action per user (`POST /api/v1/users/{id}/keys/revoke`). Preserve user edit (`PATCH /api/v1/users/{id}`) and delete (`DELETE /api/v1/users/{id}`, surfacing bootstrap replacement 409 error cleanly). |
| **Settings** | Evolved | Add superadmin-only section for `allowed_email_domains` (tag/multiline domain editor noting empty = invite-only), `account_session_ttl_hours`, and `account_session_sliding`. Add SMTP test card (`POST /api/v1/settings/smtp-test` with recipient email). Keep webhook test (`POST /api/v1/settings/webhook-test`) and `POST /api/v1/sessions/revoke-all`. |
| **Account** (`Account`, `PasswordForm`, `ApiKeyManager`) | Evolved | Unified hub accessible in both Zone 1-only and Zone 1+2 states: edit profile (`PATCH /api/v1/account/me`), change password (`POST /api/v1/account/password`), manage up to 3 API keys (`GET/POST /api/v1/account/keys`, `DELETE /api/v1/account/keys/{id}`), inspect/disconnect/switch active Zone 2 key, and view RBAC profiles/permissions when Zone 2 is connected. Remove legacy forced `ChangePassword` screen (no longer in `vpnhub-api` `User` schema). |

### 6. OpenAPI Contract Sync & RFC 9457 Error Handling

- Commit `openapi/openapi.yaml` in `vpnhub-front` (exported from `vpnhub-api` via `go run ./cmd/vpnhub-api openapi -o ...`), so CI and builds are completely reproducible without requiring the `vpnhub-api` repo at build time.
- Provide `npm run api:types` running `openapi-typescript openapi/openapi.yaml -o src/api/schema.d.ts`, plus an optional convenience script `npm run api:sync` (configurable via `VPNHUB_API_DIR=../vpnhub-api`) to re-export `openapi.yaml` and regenerate types locally.
- `src/api/client.ts` wraps `openapi-fetch` with `baseUrl: ""`, `credentials: "same-origin"`, a response middleware that dispatches `sessionEvents` (`zone1-expired` / `zone2-expired`) on `401`, and `errMsg(err)` parsing Huma v2 RFC 9457 Problem Details (`detail`, `title`, and `errors[].location + message`).

### 7. Container Packaging & CI/CD

- **Dockerfile (3-stage `node:22-alpine`)**:
  1. `deps`: installs `package.json` + `package-lock.json` via `npm ci`.
  2. `build`: runs `npm run build` (Vite SPA -> `dist/` + BFF TypeScript -> `dist-server/`).
  3. `runtime`: clean `node:22-alpine`, installs production dependencies only (`npm ci --omit=dev`), copies `dist/` and `dist-server/`, runs as non-root `node` user (`USER node`), exposes `BFF_PORT=3000`, defines `HEALTHCHECK` calling `http://127.0.0.1:3000/healthz` via Node one-liner (no `curl` needed).
- **CI/CD (`.github/workflows/ci-release.yml`)**:
  - Mirror `vpnhub-api`'s workflow structure:
    - Job 1 (`check`): `npm ci`, `npm run typecheck`, `npm test`, `npm run build`.
    - Job 2 (`docker-publish`, on `push` to `main` or `v*` tags): QEMU + Buildx multi-arch (`linux/amd64,linux/arm64`) pushed to `ghcr.io/${{ github.repository }}` with branch, semver, and sha tags.

## Risks / Trade-offs

- **[Risk] Sessions cleared if the BFF container restarts** → Mitigation: Acceptable for long-running single-container deployment; operators simply sign in again or paste their API key pair without losing any domain data (all state lives in `vpnhub-api`).
- **[Risk] Unbounded memory growth from abandoned sessions** → Mitigation: In-memory store enforces per-session TTL (`BFF_SESSION_TTL_SECONDS`) and runs a periodic `unref()`'d sweep to evict expired entries.
- **[Risk] Upstream `vpnhub-api` contract drift** → Mitigation: `openapi/openapi.yaml` is checked in, `npm run api:types` regenerates `src/api/schema.d.ts`, and `npm run typecheck` runs in CI on every PR.
- **[Risk] SSE connection leaks if reverse proxy or browser drops abruptly** → Mitigation: BFF wires both `c.req.raw.signal` and the underlying Node `IncomingMessage`/`ServerResponse` `close` event to an `AbortController` passed into upstream `fetch()`, verified by an automated BFF SSE abort test.
- **[Risk] `DELETE /api/v1/account/keys/{id}` revoking the currently active Zone 2 key** → Mitigation: When the user revokes the key matching `session.zone2_key_id`, the UI calls `POST /bff/auth/disconnect-key` (and as a safety net, any subsequent upstream `401` on Zone 2 also auto-clears `z2` in the server-side session).
- **[Risk] CSRF on cookie-authenticated BFF endpoints** → Mitigation: `SameSite=Lax` blocks cross-site POST/PUT/PATCH/DELETE cookies, plus BFF checks `Origin`/`Sec-Fetch-Site` on mutating requests (optional defense-in-depth for non-GET routes).

## Migration Plan

1. Initialize `vpnhub-front` workspace, commit initial `openapi/openapi.yaml` exported from `vpnhub-api`, and generate `src/api/schema.d.ts`.
2. Build and test the thin BFF (`server/`) with unit/integration tests covering the opaque in-memory session store, cookie flags, Zone 0/1/2 header injection, 401 invalidation, and SSE upstream cancellation.
3. Port design system tokens and core UI primitives from `vpners/web` and wire History API router + typed `openapi-fetch` client.
4. Implement Zone 0/1/2 auth & onboarding screens (`Login`, `Signup`, `Verify`, `ConnectKey`, `ApiKeyManager`, `BootstrapBanner`).
5. Port and adapt all 7 operational pages (`Dashboard`, `Tunnels`, `Logs`, `Profiles`, `Users`, `Settings`, `Account`).
6. Add `Dockerfile`, `.env.example`, `compose.example.yaml`, `README.md`, and `.github/workflows/ci-release.yml`, then run full `typecheck`, `test`, and `build` verification.
