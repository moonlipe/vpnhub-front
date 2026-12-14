# Spec Delta

## Purpose

Implements the complete two-zone authentication lifecycle and SMTP-verified onboarding experience: public organization discovery, domain-gated self-signup, email verification for both signups and invitations, Zone 1 account and 3-key management, and Zone 2 operational pairing.

## ADDED Requirements

### Requirement: Zone 0 public onboarding discovery and branding
Unauthenticated visitors SHALL see the organization name, subtitle, and `bootstrap_warning` banner loaded from `GET /api/v1/onboarding/config`, with self-signup visibility strictly gated by `self_signup_enabled`.

#### Scenario: Self-signup disabled (invite-only mode)
- **WHEN** `GET /api/v1/onboarding/config` returns `self_signup_enabled: false`
- **THEN** the login view hides the self-signup button/link and displays only account login and direct Zone 2 API key connection options

#### Scenario: Self-signup enabled
- **WHEN** `GET /api/v1/onboarding/config` returns `self_signup_enabled: true`
- **THEN** the login view displays a self-signup action leading to the registration form

#### Scenario: Bootstrap warning visible before login
- **WHEN** `GET /api/v1/onboarding/config` returns `bootstrap_warning: true`
- **THEN** the public auth screen displays a clear warning indicating that a disposable bootstrap admin account is still active

### Requirement: Self-signup, email verification, and resend flows
The frontend SHALL support self-signup (`POST /api/v1/onboarding/signup`), verification resend (`POST /api/v1/onboarding/resend`), and token verification at `/verify?token=...` (`POST /api/v1/onboarding/verify`) covering both self-signup confirmation and invited user password setup.

#### Scenario: Self-signup submission and resend
- **WHEN** a user submits `username`, `email`, optional `display_name`, and `password` (minimum 8 characters) on the self-signup view
- **THEN** the app calls `POST /api/v1/onboarding/signup`, displays confirmation instructions to check email, and offers a resend action calling `POST /api/v1/onboarding/resend`

#### Scenario: Confirming a self-signup token
- **WHEN** a user opens `/verify?token=<token>` from a self-signup email and confirms verification
- **THEN** the app submits `{ token }` to `POST /api/v1/onboarding/verify`, displays success confirmation, and links to the login view

#### Scenario: Accepting an admin invitation and setting password
- **WHEN** an invited user opens `/verify?token=<token>`
- **THEN** the verification view allows entering/confirming `username`, optional `display_name`, and `password` (minimum 8 characters, with confirmation), submits them to `POST /api/v1/onboarding/verify`, and redirects or links to login upon success

#### Scenario: Expired or invalid verification token
- **WHEN** `POST /api/v1/onboarding/verify` returns HTTP `400` or `410`
- **THEN** the view displays the error reason clearly and offers a path to request a new verification email or return to login

### Requirement: Zone 1 account login and API key management (3-key limit)
Users authenticated in Zone 1 SHALL be able to manage their profile (`GET/PATCH /api/v1/account/me`), change their password (`POST /api/v1/account/password`), and manage up to 3 active rotatable API keys (`GET/POST /api/v1/account/keys`, `DELETE /api/v1/account/keys/{id}`).

#### Scenario: Creating an API key shows credentials once
- **WHEN** a Zone 1 user creates a new API key with a name and optional expiration date
- **THEN** the UI calls `POST /api/v1/account/keys`, displays `api_key` and `api_secret` in a one-time reveal modal/panel with copy actions and a warning that `api_secret` cannot be retrieved again, and refreshes the key list

#### Scenario: Enforcing the 3 active keys limit in UX
- **WHEN** a user already has 3 non-revoked API keys listed by `GET /api/v1/account/keys`
- **THEN** the UI clearly indicates that the 3-key limit has been reached and prompts the user to revoke an existing key before creating another

#### Scenario: Revoking an API key
- **WHEN** a user confirms revocation of an API key
- **THEN** the UI calls `DELETE /api/v1/account/keys/{id}` and updates the list; if the revoked key was the active Zone 2 key in the BFF session, Zone 2 is disconnected cleanly

### Requirement: Zone 2 operational pairing flow
Operators SHALL be able to activate Zone 2 operational access in the BFF session either by pasting an existing `api_key` + `api_secret` pair or, when authenticated in Zone 1, by creating and automatically binding a new key in one action.

#### Scenario: Pairing Zone 2 right after Zone 1 login
- **WHEN** a user logs in via Zone 1 (`POST /bff/auth/login`) and has no Zone 2 key bound in the BFF session
- **THEN** the app presents the Zone 2 connection gate (while still allowing access to Zone 1 Account & Keys management) with two clear options: "Create and connect a new key" (when fewer than 3 active keys exist, showing the same one-time `api_key` + `api_secret` reveal modal used for all key creations before entering the operational panel) and "Connect an existing `api_key` + `api_secret`"

#### Scenario: Direct Zone 2 connection without Zone 1 login
- **WHEN** an operator chooses to connect directly with an existing `api_key` + `api_secret` on the login screen
- **THEN** the BFF validates the pair via `GET /api/v1/whoami`, stores it in the `HttpOnly` session, and opens the operational panel (with Zone 1 password/key management gated behind optional Zone 1 sign-in)

#### Scenario: Switching or disconnecting Zone 2 key
- **WHEN** an operator disconnects Zone 2 from the account or header menu
- **THEN** the BFF clears Zone 2 credentials and returns the UI to the Zone 2 pairing screen (if Zone 1 is still active) or the login screen (if Zone 1 is inactive)
