# Spec Delta

## Purpose

Ensures frontend and BFF API interactions stay strictly aligned with the standalone `vpnhub-api` OpenAPI 3.1 contract through automated TypeScript type generation and RFC 9457 Problem Details error handling.

## ADDED Requirements

### Requirement: OpenAPI 3.1 contract synchronization and type generation
The repository SHALL store or reference the `vpnhub-api` OpenAPI 3.1 YAML contract and provide an `npm run api:types` script that deterministically generates TypeScript path and component schema definitions.

#### Scenario: Generating TypeScript types from OpenAPI spec
- **WHEN** a developer runs `npm run api:types`
- **THEN** TypeScript types matching all `/api/v1/*` paths, request bodies, query parameters, and response schemas in `openapi.yaml` are generated into a dedicated source file and pass `npm run typecheck`

#### Scenario: Contract drift is caught at compile time
- **WHEN** `openapi.yaml` is refreshed from `vpnhub-api` with a renamed or removed response field used by the UI
- **THEN** `npm run typecheck` fails with a TypeScript error pointing to the affected frontend call site

### Requirement: Typed same-origin HTTP client with Problem Details parsing
The frontend SHALL communicate with `/api/v1/*` and `/bff/*` via a typed client targeting same-origin endpoints (`credentials: "same-origin"`) and normalize RFC 9457 `application/problem+json` error payloads into human-readable messages.

#### Scenario: Problem Details validation error extraction
- **WHEN** `vpnhub-api` returns an HTTP `422` or `400` `application/problem+json` body containing `detail` and field `errors`
- **THEN** the client error formatter produces a readable message combining `detail` and validation error details rather than a generic status string

#### Scenario: Session expiration event notification
- **WHEN** any Zone 1 or Zone 2 API call returns HTTP `401`
- **THEN** the client dispatches a zone-specific session-expired event so the UI smoothly transitions the user back to the appropriate authentication or Zone 2 pairing screen
