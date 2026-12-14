# Tasks

## 1. Workspace Scaffolding & OpenAPI Type Generation

- [x] 1.1 Initialize `package.json`, `tsconfig.json`, `tsconfig.server.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, and `.gitignore` with React 19, Vite, Tailwind CSS v4 (`@tailwindcss/vite`, `@tailwindcss/forms`), `@fontsource/*`, `material-symbols`, `hono`, `@hono/node-server`, `openapi-typescript`, `openapi-fetch`, `tsx`, and `vitest`, then verify `npm install` completes cleanly
- [x] 1.2 Export `openapi/openapi.yaml` from `/home/fomm/projetos/neog/vpnhub-api` (`go run ./cmd/vpnhub-api openapi -o ...`), wire `npm run api:types` (`openapi-typescript openapi/openapi.yaml -o src/api/schema.d.ts`) and `npm run api:sync`, and verify `npm run api:types` generates `src/api/schema.d.ts` without errors

## 2. Thin BFF Server, Opaque Session Store & SSE Proxy

- [x] 2.1 Implement `server/config.ts` and `server/session.ts` with an opaque in-memory session store (`Map<sessionId, BffSession>`, 32-byte random ID, TTL expiration, periodic sweep, session ID rotation on login) and `HttpOnly; SameSite=Lax; Secure` cookie helpers (configurable via `BFF_COOKIE_SECURE`, `BFF_SESSION_TTL_SECONDS`, `BFF_COOKIE_NAME`), and verify unit tests in `server/__tests__/session.test.ts` pass (CRUD, rotation, expiry/sweep, cookie flags)
- [x] 2.2 Implement `server/zones.ts` and `server/routes/auth.ts` (`/bff/session`, `/bff/auth/login`, `/bff/auth/connect-key`, `/bff/auth/create-and-connect-key`, `/bff/auth/disconnect-key`, `/bff/auth/logout`) ensuring raw `token` and `api_secret` are never leaked on status/login/connect endpoints and verifying auth route tests in `server/__tests__/proxy.test.ts` pass
- [x] 2.3 Implement `server/routes/proxy.ts` for `/api/v1/*` Zone 0/1/2 header injection, missing-zone `401` Problem Details responses, upstream `401` per-zone cookie invalidation, and verify zone proxy tests in `server/__tests__/proxy.test.ts` pass
- [x] 2.4 Implement `server/routes/sse.ts` for unbuffered `GET /api/v1/vpns/:id/logs` SSE streaming with Zone 2 header injection and `AbortController` upstream cancellation on client disconnect, and verify `server/__tests__/sse.test.ts` passes
- [x] 2.5 Implement `server/app.ts` and `server/index.ts` assembling `/healthz`, `/bff/*`, `/api/v1/*`, static `dist/` hosting, History API SPA fallback (verifying `/verify?token=abc` serves `index.html` while `/api/v1/unknown` returns JSON), and verify `npm test -- server` and `tsc -p tsconfig.server.json` pass

## 3. Typed Frontend Client, Design System & Routing Foundation

- [x] 3.1 Implement `src/api/client.ts` using `openapi-fetch` (same-origin), BFF auth helpers, zone-specific `sessionEvents`, and RFC 9457 `application/problem+json` `errMsg` parser, and verify unit tests in `src/api/__tests__/client.test.ts` pass
- [x] 3.2 Port `src/styles.css`, `src/theme-init.ts`, `src/lib/format.ts`, and `src/components/ui.tsx` + `ThemeToggle.tsx` + `PermToggle.tsx` from `/home/fomm/projetos/neog/vpners/web`, verifying `npm run typecheck` passes
- [x] 3.3 Implement History API `src/router.tsx` (with query param parsing and legacy `#/...` redirect), `src/context/app-context.tsx` (hydrating Zone 0 config, BFF session status, Zone 1 `/api/v1/account/me`, and Zone 2 `/api/v1/whoami`, plus toast and `usePoll`), and verify `npm run typecheck` passes

## 4. Zone 0 Onboarding, Zone 1 Account/Keys & Zone 2 Pairing UI

- [x] 4.1 Implement `src/components/AuthShell.tsx`, `src/pages/Login.tsx` (loading `/api/v1/onboarding/config`, gating self-signup by `self_signup_enabled`, displaying `bootstrap_warning`, and supporting both Zone 1 login and direct Zone 2 API key connect tab), and verify typecheck and unit/render checks pass
- [x] 4.2 Implement `src/pages/Signup.tsx` (`POST /api/v1/onboarding/signup` + `POST /api/v1/onboarding/resend`) and `src/pages/Verify.tsx` (`/verify?token=...` handling both signup confirmation and invitation username/display_name/password setup via `POST /api/v1/onboarding/verify`), verifying `npm run typecheck` passes
- [x] 4.3 Implement `src/components/ApiKeyManager.tsx` (up to 3 active rotatable keys, create modal with one-time `api_key` + `api_secret` reveal and copy actions, 3-key limit UX, and revocation), `src/components/PasswordForm.tsx`, and `src/pages/ConnectKey.tsx` (1-click create-and-connect reusing the same one-time reveal modal before entering the panel, or paste existing pair), verifying `npm run typecheck` passes

## 5. Operational Panel Shell & Pages Migration

- [x] 5.1 Implement `src/components/BootstrapBanner.tsx` (persistent warning whenever `bootstrap_warning === true`), port `src/components/MFABanner.tsx`, and adapt `src/components/Layout.tsx` + `src/App.tsx` + `src/pages/NotFound.tsx` with `/api/v1/whoami` RBAC gating and Zone 2 disconnect/logout controls, verifying `npm run typecheck` passes
- [x] 5.2 Port and adapt `src/components/TrafficChart.tsx`, `src/components/VPNCard.tsx`, `src/components/useVPNActions.tsx`, and `src/pages/Dashboard.tsx` to generated OpenAPI types (`DashboardOutBody`, `VpnView`, `Event`, `/api/v1/inventory/sync`), verifying `npm run typecheck` passes
- [x] 5.3 Port and adapt `src/components/TunnelEditor.tsx`, `src/components/TunnelImport.tsx` (using server-side batch `POST /api/v1/tunnels/import` and rendering `BatchImportOutBody.results[]`), and `src/pages/Tunnels.tsx` (adapting secret reveal to `VpnSecretsOutBody`: `gateway`, `endpoints`, `wg_public_keys`), verifying `npm run typecheck` passes
- [x] 5.4 Port and adapt `src/components/LiveConsole.tsx` (SSE via `/api/v1/vpns/{id}/logs` and `/api/v1/vpns/{id}/logs/sources`) and `src/pages/Logs.tsx` (`/api/v1/events`), verifying `npm run typecheck` passes
- [x] 5.5 Port and adapt `src/pages/Profiles.tsx` (`/api/v1/profiles*`) and evolve `src/pages/Users.tsx` (SMTP invite `POST /api/v1/users/invite`, pending invitations list/cancel `/api/v1/users/invitations*`, user key revocation `POST /api/v1/users/{id}/keys/revoke`, and bootstrap deletion guard feedback), verifying `npm run typecheck` passes
- [x] 5.6 Evolve `src/pages/Settings.tsx` (superadmin `allowed_email_domains`, `account_session_ttl_hours`, `account_session_sliding`, `POST /api/v1/settings/smtp-test`, webhook test, and `POST /api/v1/sessions/revoke-all`) and `src/pages/Account.tsx` (unified Zone 1 profile/password/3-keys + Zone 2 active key and RBAC summary), verifying `npm run typecheck` passes

## 6. Container Packaging, Documentation & CI/CD

- [x] 6.1 Create multi-stage Alpine `Dockerfile` (non-root `node` runtime + `/healthz` `HEALTHCHECK`) and `.dockerignore`, verifying the production build (`npm run build`) produces `dist/` and `dist-server/` matching `Dockerfile` paths
- [x] 6.2 Create `.env.example`, `compose.example.yaml`, and `README.md` documenting local development, `npm run api:types`, all BFF env vars, and Compose deployment alongside `vpnhub-api`, verifying all documented commands match `package.json` scripts
- [x] 6.3 Create `.github/workflows/ci-release.yml` running `npm ci`, `npm run typecheck`, `npm test`, and `npm run build` on PRs/pushes, plus multi-arch (`linux/amd64,linux/arm64`) GHCR publish on `main` and `v*` tags, verifying YAML syntax is valid

## 7. End-to-End Integration Verification

- [x] 7.1 Run `npm run api:types`, `npm run typecheck`, `npm test`, and `npm run build` in `/home/fomm/projetos/neog/vpnhub-front` and verify all checks exit 0
- [x] 7.2 Boot the built BFF (`node dist-server/index.js`) against a mock or local `vpnhub-api` and smoke-test `/healthz`, SPA `/verify?token=test` fallback, Zone 0/1/2 auth cookie flow, and SSE disconnect handling
