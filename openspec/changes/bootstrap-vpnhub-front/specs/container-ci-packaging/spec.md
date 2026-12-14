# Spec Delta

## Purpose

Defines containerization, local development/production configuration examples, documentation, and automated CI/CD validation and multi-architecture container publishing for `vpnhub-front`.

## ADDED Requirements

### Requirement: Multi-stage Alpine container image
The repository SHALL include a multi-stage Alpine `Dockerfile` that builds the Vite SPA and Node.js/TypeScript BFF in builder stage(s), produces a minimal non-root production Alpine runtime image containing only runtime dependencies and compiled artifacts, exposes the configurable HTTP port, and defines a container `HEALTHCHECK` against `/healthz`.

#### Scenario: Building and running the production container
- **WHEN** the container image is built from `Dockerfile` and started with `VPNHUB_API_URL`
- **THEN** the BFF serves the SPA, responds `200 OK` on `GET /healthz`, and proxies `/api/v1/*` to `VPNHUB_API_URL`

### Requirement: Environment templates, Compose example, and README documentation
The repository SHALL provide `.env.example`, `compose.example.yaml`, and `README.md` documenting local development (Vite + BFF against `vpnhub-api`), OpenAPI type regeneration (`npm run api:types`), all BFF environment variables (`VPNHUB_API_URL`, `BFF_PORT`, `BFF_SESSION_TTL_SECONDS`, `BFF_COOKIE_SECURE`, `BFF_COOKIE_NAME`, `BFF_TRUST_PROXY`), and container deployment alongside `vpnhub-api`.

#### Scenario: Developer onboarding from README and templates
- **WHEN** a developer copies `.env.example` and follows `README.md`
- **THEN** they have complete instructions to export `openapi.yaml` from `vpnhub-api`, run `npm run api:types`, start local dev servers, and deploy with Podman/Docker Compose

### Requirement: GitHub Actions CI and multi-arch GHCR publishing
The repository SHALL include a GitHub Actions workflow that runs typecheck, tests, and production build on pull requests and pushes to `main` (and version tags `v*`), and builds and pushes multi-architecture (`linux/amd64`, `linux/arm64`) container images to `ghcr.io` on pushes to `main` and `v*` tags.

#### Scenario: Pull request validation
- **WHEN** a pull request targeting `main` is opened or updated
- **THEN** CI runs `npm ci`, `npm run typecheck`, `npm test`, and `npm run build` without pushing container images

#### Scenario: Release push publishes multi-arch image
- **WHEN** a commit is pushed to `main` or a `v*` tag is pushed and CI checks pass
- **THEN** the workflow builds `linux/amd64` and `linux/arm64` images and pushes them to `ghcr.io/<owner>/<repo>` with branch, semver, and sha tags
