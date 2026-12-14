# vpnhub-front

Decoupled React 19 + Vite + Tailwind CSS v4 frontend and thin Node.js/TypeScript BFF for [`vpnhub-api`](../vpnhub-api).

## Architecture

- **Thin BFF (`server/`)**: Hono + `@hono/node-server` serving the static Vite SPA (`dist/` with History API fallback for `/verify?token=...`) and managing browser sessions via an opaque `HttpOnly; SameSite=Lax` cookie backed by an in-memory server store. Zone 1 `Bearer` tokens and Zone 2 `X-API-Key` + `X-API-Secret` credentials never leave the BFF.
- **SSE Log Streaming**: `GET /api/v1/vpns/:id/logs` streams unbuffered SSE from `vpnhub-api` with Zone 2 headers injected and immediately aborts the upstream request when the browser disconnects.
- **OpenAPI 3.1 Types**: `src/api/schema.d.ts` is generated from `openapi/openapi.yaml` via `openapi-typescript` and consumed via `openapi-fetch`.

## Local Development

1. Start `vpnhub-api` (default `http://127.0.0.1:8080`).
2. Install dependencies and generate types:
   ```bash
   npm install
   npm run api:types
   ```
3. Run both the local BFF (`:3001`, `BFF_COOKIE_SECURE=false`) and Vite dev server (`:5173`):
   ```bash
   npm run dev
   ```
   Open `http://127.0.0.1:5173`.

### Syncing OpenAPI Contract

When `vpnhub-api` changes its OpenAPI schema:
```bash
VPNHUB_API_DIR=../vpnhub-api npm run api:sync
```

## Scripts

- `npm run dev`: Run BFF (`3001`) and Vite (`5173`) concurrently.
- `npm run api:types`: Regenerate `src/api/schema.d.ts` from `openapi/openapi.yaml`.
- `npm run typecheck`: Typecheck both frontend (`tsconfig.json`) and BFF (`tsconfig.server.json`).
- `npm test`: Run Vitest unit and BFF proxy/SSE tests.
- `npm run build`: Build Vite SPA (`dist/`) and BFF (`dist-server/`).
- `npm start`: Run production BFF (`node dist-server/index.js`).

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `VPNHUB_API_URL` | `http://127.0.0.1:8080` | Upstream `vpnhub-api` base URL |
| `BFF_PORT` | `3000` | HTTP port for the BFF |
| `BFF_COOKIE_NAME` | `vpnhub_bff_session` | Name of the `HttpOnly` session cookie |
| `BFF_COOKIE_SECURE` | `true` | Set `false` for local HTTP without TLS |
| `BFF_SESSION_TTL_SECONDS` | `604800` | Sliding in-memory session TTL (seconds) |
| `BFF_TRUST_PROXY` | `true` | Trust reverse proxy headers |
| `BFF_STATIC_DIR` | `dist` | Path to built Vite assets |

## Container Deployment

```bash
cp .env.example .env
podman build -t vpnhub-front:local .
podman compose -f compose.example.yaml up -d
```
