# Proposal

## Why

The VPN Hub backend has been decoupled into a standalone, API-first REST service (`vpnhub-api`) using OpenAPI 3.1, two-zone authentication (Zone 1 `Bearer` account sessions and Zone 2 `X-API-Key` + `X-API-Secret` operational keys), and SMTP-verified onboarding. The original embedded UI (`vpners/web`) relies on single-zone panel cookies, hand-written TypeScript types, and legacy user/import endpoints, so we need a standalone `vpnhub-front` application with a thin BFF that preserves and evolves the design system without ever exposing account tokens or API secrets to browser storage.

## What Changes

- **Bootstrap `vpnhub-front` monorepo/single-package workspace** with React 19, Vite, Tailwind CSS v4, `@fontsource/*`, `material-symbols`, and a thin Node.js/TypeScript BFF server.
- **Introduce a thin BFF with `HttpOnly` cookie sessions** that serves the built Vite SPA (`dist/` with History API fallback), keeps Zone 1 (`Bearer`) and Zone 2 (`X-API-Key` + `X-API-Secret`) credentials strictly server-side, injects the appropriate auth headers when proxying `/api/v1/*` to `VPNHUB_API_URL`, and streams SSE logs (`GET /api/v1/vpns/{id}/logs`) with upstream abort on client disconnect.
- **Generate TypeScript types and client from `vpnhub-api` OpenAPI 3.1** using `openapi-typescript` and `openapi-fetch` via `npm run api:types`, with RFC 9457 Problem Details error parsing.
- **Implement 2-Zone authentication and SMTP onboarding flows**:
  - Zone 0 (Public): organization branding and `bootstrap_warning` via `GET /api/v1/onboarding/config`, self-signup gated by `self_signup_enabled`, email verification at `/verify?token=...` (supporting both self-signup confirmation and invitation password/username setup), verification resend, and account login.
  - Zone 1 (Account): self-service account profile, password rotation, management of up to 3 rotatable API keys (with one-time `api_key` + `api_secret` display on creation), and Zone 2 pairing (binding an existing key/secret pair or creating-and-binding one directly into the BFF session).
  - Zone 2 (Operational): session hydration via `GET /api/v1/whoami` (RBAC flags `admin`, `settings`, `power`, `edit`, `reveal`, profiles, org info, and persistent `bootstrap_warning` banner).
- **Port and evolve all operational pages from `vpners/web`**: `Dashboard`, `Tunnels` (migrating to server-side `POST /api/v1/tunnels/import` and updated `VpnSecretsOutBody`), `Logs` (SSE via BFF + audit events), `Profiles`, `Users` (SMTP invitations via `POST /api/v1/users/invite`, pending invitation list/cancellation, and `POST /api/v1/users/{id}/keys/revoke`), `Settings` (adding `allowed_email_domains`, `account_session_ttl_hours`, `account_session_sliding`, and `POST /api/v1/settings/smtp-test`), and `Account`.
- **Add container packaging and CI/CD**: multi-stage Alpine `Dockerfile`, `.env.example`, `compose.example.yaml`, `README.md`, and GitHub Actions workflow for typecheck, tests, build, and multi-arch GHCR publishing.

## Capabilities

### New Capabilities

- `bff-proxy-session`: Thin BFF server serving static SPA assets with History API fallback, `HttpOnly` cookie session management keeping Zone 1 and Zone 2 secrets out of browser storage, upstream `/api/v1/*` header injection proxy, and cancellable SSE log streaming proxy.
- `openapi-typed-client`: OpenAPI 3.1 contract management (`openapi.yaml`), `npm run api:types` schema generation (`openapi-typescript`), typed `openapi-fetch` client targeting same-origin BFF routes, and RFC 9457 Problem Details error handling.
- `two-zone-auth-onboarding`: Zone 0 public onboarding (`config`, gated `signup`, `/verify?token=...` for signup and invite password setup, `resend`, `login`), Zone 1 account and 3-key management, and Zone 2 operational key pairing/unpairing UX.
- `operational-panel-ui`: Ported and evolved React 19 + Tailwind CSS v4 design system and operational pages (`Dashboard`, `Tunnels`, `Logs`, `Profiles`, `Users`, `Settings`, `Account`) governed by `/api/v1/whoami` RBAC and persistent `bootstrap_warning` banner.
- `container-ci-packaging`: Multi-stage Alpine Docker build, runtime environment configuration (`.env.example`, `compose.example.yaml`, `README.md`), and GitHub Actions CI/CD with multi-arch GHCR image publishing.

### Modified Capabilities

<!-- None: greenfield repository with no existing capabilities. -->

## Impact

- **Repository**: `/home/fomm/projetos/neog/vpnhub-front` (greenfield TypeScript/React/Vite/Node.js codebase, Dockerfile, compose, docs, and `.github/workflows/`).
- **Upstream API**: Consumes `/home/fomm/projetos/neog/vpnhub-api` OpenAPI 3.1 contract (`/api/v1/*` and `/healthz`); requires no breaking changes to `vpnhub-api`.
- **Design System Reference**: Ports tokens, components, and layouts from `/home/fomm/projetos/neog/vpners/web` without modifying `vpners`.
- **Dependencies**: React 19, Vite, Tailwind CSS v4 (`@tailwindcss/vite`, `@tailwindcss/forms`), `@fontsource/*`, `material-symbols`, `openapi-typescript`, `openapi-fetch`, lightweight Node.js BFF framework (e.g., Hono + `@hono/node-server`), and Vitest for unit/BFF tests.
