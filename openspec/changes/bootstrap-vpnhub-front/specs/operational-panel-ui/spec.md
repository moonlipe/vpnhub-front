# Spec Delta

## Purpose

Ports and evolves the `vpners/web` React 19 + Tailwind CSS v4 design system and all operational management screens to run against `vpnhub-api` Zone 2 endpoints, `/api/v1/whoami` RBAC permissions, and persistent bootstrap security alerts.

## ADDED Requirements

### Requirement: Design system continuity and RBAC shell
The application SHALL preserve the `vpners/web` visual tokens (`@fontsource/plus-jakarta-sans`, `@fontsource/schibsted-grotesk`, `@fontsource/spline-sans-mono`, `material-symbols`, light/dark surface and semantic color tokens), load operator state from `GET /api/v1/whoami`, gate navigation and actions by `access` flags (`admin`, `settings`, `power`, `edit`, `reveal`), and display a persistent warning banner whenever `bootstrap_warning` is `true`.

#### Scenario: Persistent bootstrap admin banner
- **WHEN** `GET /api/v1/whoami` returns `bootstrap_warning: true`
- **THEN** the main layout renders a persistent, non-dismissible warning banner informing the operator to invite and verify a permanent superadmin and delete the disposable bootstrap account, with a quick link to `/usuarios` when `access.settings` or `access.admin` is true

#### Scenario: RBAC navigation gating
- **WHEN** `GET /api/v1/whoami` returns `access.settings: false`
- **THEN** `Profiles`, `Users`, and `Settings` links are hidden from the sidebar and direct navigation to those routes renders an unauthorized/not-found view

#### Scenario: Active MFA banner polling
- **WHEN** the operator is in Zone 2 and `GET /api/v1/mfa` returns pending Forti SAML MFA challenges
- **THEN** the layout displays the interactive MFA notification banner matching `vpners/web`

### Requirement: Dashboard and inventory overview
The `Dashboard` page SHALL display operational KPIs, status distribution, traffic chart (`GET /api/v1/dashboard`), VPN fleet cards (`GET /api/v1/vpns`), recent audit/system events (`GET /api/v1/events`), and manual inventory synchronization (`POST /api/v1/inventory/sync`) respecting RBAC permissions.

#### Scenario: Dashboard polling and period selection
- **WHEN** the operator selects a traffic chart period (`1h`, `6h`, `24h`, `7d`) on `Dashboard`
- **THEN** the UI fetches `GET /api/v1/dashboard?period=<period>` and renders RX/TX series using the design system chart palette

### Requirement: Tunnels management and server-side batch import
The `Tunnels` page SHALL list and inspect VPN containers (`GET /api/v1/vpns`, `GET /api/v1/vpns/{id}`), execute lifecycle actions (`POST /api/v1/vpns/{id}/{action}` when `perms.power`), edit metadata (`PATCH /api/v1/vpns/{id}` when `perms.edit`), reveal secrets (`GET /api/v1/vpns/{id}/secrets` using `endpoints`, `gateway`, and `wg_public_keys` when `perms.reveal`), manage superadmin tunnel specs (`GET/POST/PUT/DELETE /api/v1/tunnels*`, export/import single), and perform server-side batch import via `POST /api/v1/tunnels/import`.

#### Scenario: Server-side batch tunnel import
- **WHEN** a superadmin uploads a `vpnhub-tunnels` v1 JSON bundle and submits the batch import modal
- **THEN** the UI sends the bundle to `POST /api/v1/tunnels/import` and displays the per-tunnel status results returned in `results[]` (`container_name`, `status`, `detail`)

#### Scenario: Revealing tunnel secrets with updated API schema
- **WHEN** an operator with `perms.reveal` clicks "Reveal" on a tunnel
- **THEN** the UI calls `GET /api/v1/vpns/{id}/secrets` and displays `gateway`, `endpoints`, and `wg_public_keys`

### Requirement: Logs & Audit with live SSE console
The `Logs` page SHALL provide both the filterable audit/system event log (`GET /api/v1/events`) and the live container/daemon log console backed by `GET /api/v1/vpns/{id}/logs/sources` and SSE streaming via `/api/v1/vpns/{id}/logs`.

#### Scenario: Switching log source restarts SSE stream cleanly
- **WHEN** the operator selects a different VPN container or log source in the live console
- **THEN** the previous SSE connection is closed (triggering BFF upstream cancellation) and a new SSE stream opens for the selected VPN and source

### Requirement: Profiles management
The `Profiles` page SHALL allow operators with `access.settings` to list, create, update, and delete RBAC access profiles (`GET/POST /api/v1/profiles`, `PUT/DELETE /api/v1/profiles/{id}`) and assign per-VPN permissions (`power`, `edit`, `reveal`, `settings`).

#### Scenario: Creating an access profile
- **WHEN** an administrator submits a new profile with VPN permission rules
- **THEN** the UI calls `POST /api/v1/profiles`, shows a success toast, and refreshes the profile list

### Requirement: Users management via SMTP invitations and key revocation
The `Users` page SHALL list active users (`GET /api/v1/users`), invite new users via SMTP (`POST /api/v1/users/invite`), list and cancel pending invitations (`GET /api/v1/users/invitations`, `DELETE /api/v1/users/invitations/{id}`), edit user attributes/profiles/disabled state (`PATCH /api/v1/users/{id}`), delete users (`DELETE /api/v1/users/{id}` including bootstrap account replacement guard feedback), and revoke all operational API keys of a user (`POST /api/v1/users/{id}/keys/revoke`).

#### Scenario: Inviting a new user via SMTP
- **WHEN** an administrator fills email, optional username/display_name, `is_admin`, and `profile_ids` and submits the invite form
- **THEN** the UI calls `POST /api/v1/users/invite`, displays confirmation that the verification email was dispatched, and refreshes the pending invitations table

#### Scenario: Canceling a pending invitation
- **WHEN** an administrator cancels a pending invitation from the invitations list
- **THEN** the UI calls `DELETE /api/v1/users/invitations/{id}` and removes it from the pending list

#### Scenario: Revoking all API keys for a user
- **WHEN** an administrator confirms "Revoke all keys" for a user
- **THEN** the UI calls `POST /api/v1/users/{id}/keys/revoke` and displays a confirmation toast

### Requirement: Settings management including onboarding, session TTL, and SMTP test
The `Settings` page SHALL allow editing global settings (`GET/PUT /api/v1/settings`), including organization branding, SLA/auto-restart thresholds, webhook URL + test (`POST /api/v1/settings/webhook-test`), superadmin-only onboarding & session controls (`allowed_email_domains`, `account_session_ttl_hours`, `account_session_sliding`), outbound SMTP test (`POST /api/v1/settings/smtp-test`), and global session revocation (`POST /api/v1/sessions/revoke-all`).

#### Scenario: Managing allowed email domains and Zone 1 session policy
- **WHEN** a superadmin edits `allowed_email_domains` (empty = invite-only), `account_session_ttl_hours`, and `account_session_sliding` and saves
- **THEN** the UI submits them via `PUT /api/v1/settings` and reflects the persisted configuration

#### Scenario: Sending a test SMTP email
- **WHEN** an administrator enters a recipient email and triggers SMTP test
- **THEN** the UI calls `POST /api/v1/settings/smtp-test` and displays success or the exact SMTP error detail returned by the API

### Requirement: Unified Account, Zone 1 keys, and Zone 2 connection screen
The `Account` page SHALL allow managing the operator's profile, password, theme preference, up to 3 Zone 1 API keys, and active Zone 2 BFF pairing status (showing active `key_id`, RBAC profiles/permissions from `whoami`, and actions to connect/rotate/disconnect the Zone 2 key).

#### Scenario: Account page accessible in Zone 1-only mode
- **WHEN** a user has an active Zone 1 session without Zone 2 paired
- **THEN** the user can still access Account profile, password change, and API key management, plus pair a key to enter Zone 2
