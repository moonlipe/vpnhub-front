# Spec Delta

## Purpose

Provides a thin Backend-for-Frontend (BFF) HTTP server that serves the built SPA, stores Zone 1 and Zone 2 credentials exclusively on the server behind an `HttpOnly` browser session cookie, injects upstream authentication headers for `/api/v1/*` requests, and proxies cancellable SSE log streams.

## ADDED Requirements

### Requirement: Server-side session and HttpOnly cookie isolation
The BFF SHALL manage browser sessions via a single `HttpOnly`, `SameSite=Lax` cookie whose `Secure` attribute is enabled by default and configurable for local HTTP development. Zone 1 account `Bearer` tokens and Zone 2 `X-API-Key` + `X-API-Secret` credentials SHALL NEVER be returned to browser JavaScript for persistence in `localStorage` or `sessionStorage`.

#### Scenario: Zone 1 login stores account token server-side
- **WHEN** the browser submits valid credentials to the BFF login endpoint
- **THEN** the BFF authenticates against upstream `POST /api/v1/account/login`, stores the returned account session token server-side linked to the browser session, sets an `HttpOnly; SameSite=Lax` session cookie, and omits the raw `token` from the JSON body returned to the browser

#### Scenario: Session status introspection exposes capabilities without secrets
- **WHEN** the browser requests the BFF session status endpoint
- **THEN** the BFF returns boolean flags indicating whether Zone 1 and Zone 2 credentials are active (plus non-secret metadata such as `api_key_id` and session expiry), without ever returning `token` or `api_secret`

#### Scenario: Local HTTP development cookie mode
- **WHEN** the BFF is configured with insecure cookie mode enabled for local HTTP development
- **THEN** the session cookie omits the `Secure` attribute while preserving `HttpOnly` and `SameSite=Lax`

### Requirement: Zone-aware API proxy and header injection
The BFF SHALL forward `/api/v1/*` requests to `VPNHUB_API_URL` and automatically inject the upstream credentials required by the route's security zone.

#### Scenario: Zone 0 public routes require no credentials
- **WHEN** the browser requests a public onboarding route (`/api/v1/onboarding/config`, `/api/v1/onboarding/signup`, `/api/v1/onboarding/verify`, `/api/v1/onboarding/resend`)
- **THEN** the BFF proxies the request to `VPNHUB_API_URL` without requiring an active session cookie or injecting auth headers

#### Scenario: Zone 1 account routes inject Bearer token
- **WHEN** the browser requests a Zone 1 route (`/api/v1/account/me`, `/api/v1/account/password`, `/api/v1/account/keys`, `/api/v1/account/keys/{id}`) with an active Zone 1 BFF session
- **THEN** the BFF injects `Authorization: Bearer <account_session>` on the upstream request

#### Scenario: Zone 2 operational routes inject API key and secret
- **WHEN** the browser requests a Zone 2 operational route (`/api/v1/whoami`, `/api/v1/dashboard`, `/api/v1/vpns*`, `/api/v1/tunnels*`, `/api/v1/mfa`, `/api/v1/events`, `/api/v1/profiles*`, `/api/v1/users*`, `/api/v1/settings*`, `/api/v1/inventory/sync`, `/api/v1/sessions/revoke-all`) with paired Zone 2 credentials in the BFF session
- **THEN** the BFF injects `X-API-Key` and `X-API-Secret` headers on the upstream request

#### Scenario: Missing zone credentials return 401 without upstream call
- **WHEN** the browser calls a Zone 1 or Zone 2 route without the corresponding credentials stored in its BFF session
- **THEN** the BFF responds with HTTP `401` (`application/problem+json`) identifying the missing zone

#### Scenario: Upstream 401 invalidates stale zone credentials
- **WHEN** upstream `vpnhub-api` responds with HTTP `401` to a Zone 1 or Zone 2 proxied request
- **THEN** the BFF clears the rejected zone's credentials from the server-side session while preserving the other zone if still valid, and forwards the `401` response to the browser

### Requirement: Zone 2 credential binding and full logout
The BFF SHALL provide dedicated session endpoints to bind, mint-and-bind, and unbind Zone 2 credentials, as well as to perform full logout across both zones.

#### Scenario: Bind existing API key and secret to BFF session
- **WHEN** the browser submits an `api_key` and `api_secret` to the BFF Zone 2 connect endpoint
- **THEN** the BFF validates the pair against upstream `GET /api/v1/whoami`; if valid, stores the pair in the server-side session, ensures the `HttpOnly` cookie is set, and returns the `whoami` payload without echoing `api_secret`

#### Scenario: Mint and bind a new API key in one step
- **WHEN** an authenticated Zone 1 user requests the BFF to create and connect a new key with a label (and optional expiry)
- **THEN** the BFF calls upstream `POST /api/v1/account/keys` using the stored Zone 1 `Bearer` token, validates and stores the returned `api_key` + `api_secret` in the BFF session for Zone 2, and returns the created key metadata along with the one-time secret display payload so the operator may copy it once if desired

#### Scenario: Unbind Zone 2 without ending Zone 1
- **WHEN** the browser calls the BFF Zone 2 disconnect endpoint
- **THEN** the BFF removes `X-API-Key` and `X-API-Secret` from the server-side session while keeping the Zone 1 `Bearer` token intact

#### Scenario: Full logout clears both zones and cookie
- **WHEN** the browser calls the BFF logout endpoint
- **THEN** the BFF revokes any stored Zone 1 token via upstream `POST /api/v1/account/logout` (best-effort), destroys the server-side session, and expires the `HttpOnly` cookie

### Requirement: Cancellable SSE log streaming proxy
The BFF SHALL proxy Server-Sent Events from `GET /api/v1/vpns/{id}/logs` (preserving `source`, `tail`, and `follow` query parameters) with Zone 2 headers injected and without response buffering.

#### Scenario: Live SSE log streaming
- **WHEN** the browser opens an SSE stream to `/api/v1/vpns/{id}/logs` with an active Zone 2 BFF session
- **THEN** the BFF opens an upstream request to `VPNHUB_API_URL/api/v1/vpns/{id}/logs` with `X-API-Key` and `X-API-Secret`, disables proxy buffering (`X-Accel-Buffering: no`, `Cache-Control: no-cache`), and flushes SSE chunks immediately as they arrive

#### Scenario: Client disconnect aborts upstream SSE stream
- **WHEN** the browser closes the SSE connection or navigates away
- **THEN** the BFF immediately aborts the upstream fetch/stream request so `vpnhub-api` stops tailing the container logs

### Requirement: Static SPA hosting with History API fallback and healthcheck
The BFF SHALL serve the compiled Vite static bundle (`dist/`), fall back to `index.html` for non-API navigation paths (including `/verify`), and expose a BFF health endpoint.

#### Scenario: Direct navigation to email verification link
- **WHEN** a user opens `/verify?token=<token>` directly in the browser
- **THEN** the BFF serves `dist/index.html` with HTTP `200` so the SPA handles the verification flow

#### Scenario: Unknown API path does not fall back to HTML
- **WHEN** a client requests a non-existent path under `/api/` or `/bff/`
- **THEN** the BFF returns a JSON error status rather than `index.html`

#### Scenario: BFF healthcheck endpoint
- **WHEN** an orchestrator requests `GET /healthz` on the BFF
- **THEN** the BFF responds with HTTP `200` JSON indicating BFF readiness (and optional upstream reachability metadata)
