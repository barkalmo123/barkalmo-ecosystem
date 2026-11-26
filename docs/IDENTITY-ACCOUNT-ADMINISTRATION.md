# Shared identity account administration

## Scope
This module administers shared identity accounts only. It does not move or merge Careers, Community Hub, Academy, LMS, Code Studio, merchant, finance or other product records into the identity store.

## Endpoints
All endpoints require a verified gateway identity. The gateway splits the namespace into `admin-account-directory` (`GET`, `admin:accounts:read`) and `admin-account-administration` (`POST`/`PATCH`/`DELETE`, `admin:accounts:manage`). The domain service independently repeats the read/manage checks; route admission is not a substitute for service authorization.

- `GET /v1/admin/accounts?q=&status=&limit=&cursor=` — safe account directory projection.
- `POST /v1/admin/accounts/invitations` — retired with HTTP 410 (`PUBLIC_REGISTRATION_REQUIRED`). Public users create their own accounts through `/account.html`; administrators cannot create duplicate logins.
- `PATCH /v1/admin/accounts/:accountId/status` — body `{status, reason}`; statuses are active, suspended or closed.
- `POST /v1/admin/accounts/:accountId/identities` — body `{provider, providerAssertion, reason}`; the assertion must be one-time, cryptographically verified, audience-bound and bound to the target account. The verified provider subject is extracted server-side and the assertion is consumed transactionally.
- `DELETE /v1/admin/accounts/:accountId/identities/:linkId` — body `{reason}`; identity recovery policy must ensure another safe authentication path remains.
- `GET /v1/admin/accounts/:accountId/security-history?limit=` — bounded security event history.

## Security requirements
- Account identity comes only from the verified gateway subject; request bodies cannot choose the actor.
- Read and mutation capabilities are checked independently at both gateway admission and the domain-service boundary. The directory route cannot invoke mutation methods, and the mutation route cannot invoke directory reads. UI visibility is not authorization.
- Directory responses use an explicit safe projection and never expose password hashes, session tokens, invitation tokens, provider access tokens or recovery secrets.
- Invitation delivery is queued transactionally. The identity adapter must generate a high-entropy, single-use token, store only a secure hash, enforce expiry and rate limits, and deliver through an outbox worker. The token is never returned to this API.
- Supabase Auth identities are linked to central accounts by the verified immutable Auth subject (UUID), never by email matching alone. Other external providers still require an independently verified, one-time provider assertion and uniqueness checks.
- Suspension and account closure revoke active sessions. Status changes require an injected policy to protect privileged/system accounts and avoid disabling the final recovery administrator. Closing accounts is terminal in this endpoint.
- Unlinking an external identity requires a policy check that prevents account lockout.
- Every mutation requires a reason and writes an audit record in the same durable transaction.
- Security history is bounded and must be scoped to the requested account. Avoid exposing sensitive IP/device details; return only approved risk labels and safe metadata.

## Transactional identity adapter
The service is adapter-driven. The repository must implement transaction, account search/projection, account creation, invitation creation/outbox enqueue, status transition policy, session revocation, provider-subject verification, external-identity uniqueness/link/unlink policy, security history and mandatory audit persistence. Database constraints must enforce unique normalized account email, unique provider+subject, invitation one-time use, and concurrency-safe account status changes.

## Workspace
`admin-accounts.html` and `src/admin/accounts.js` provide the account directory, invitation queueing, status changes and security-history view. The page obtains an access token from `window.barkalmoAuth.getAccessToken()`; it does not persist credentials. External identity linking is intentionally not exposed as a free-text UI operation because a provider subject must first be cryptographically verified by the identity provider adapter.

## Operational status
The central identity, access-control and invitation schema migrations have been applied to the healthy Supabase project `Barkalmo123` in the Barkalmo ecosystem organization. The Supabase Auth projection trigger and role-invitation database function are installed. The API still requires the production identity adapters, trusted token/capability resolvers, invitation outbox worker, private backend database credentials, audit composition and a verified Render deployment before the workflows can be considered live. Supabase Auth email signup/confirmation sender and `/login.html` redirect allowlist must also be configured. A successful deploy alone does not prove end-to-end operation.


## Public registration and later role activation

- Public users may self-register with email/password as a customer or business client through the shared account portal. Supabase Auth owns credentials and email verification; the browser never writes privileged role assignments.
- The selected public account category is submitted only as descriptive user metadata. It is not an authorization claim and must never grant staff, finance, management, authority or administrator capabilities.
- Staff and authority invitations are a separate privileged onboarding flow. The intended behavior is to target an already existing customer/client identity by verified email, then attach the approved role to that same account after one-time invitation acceptance. It must not create a duplicate login or replace the user's existing identity.
- Public signup now receives only the least-privilege `customer` role from a database trigger. The public `account_type` metadata is ignored for authorization. A business-client selection remains descriptive and does not grant merchant, staff or authority permissions; elevated business roles require separate approval.
- The public registration UI and browser Supabase Auth bridge are implemented; live signup still depends on enabling Supabase email signups, configuring the confirmation-email sender and allowing the /login.html redirect URL in Supabase Auth settings.


## Existing-account role invitations (Phase 77)

- Supabase Auth user creation and email-verification updates are projected into `identity_private.accounts` by a server-side trigger; pre-existing Auth users are backfilled. Unverified identities remain `invited`; verified identities become `active`.
- Administrators can issue a separate role invitation to an already-existing, active, email-verified account using `POST /v1/admin/accounts/role-invitations` with the email, role key, optional department and audit reason. The operation requires `admin:accounts:manage`.
- The role must exist, must not be system-managed, and its global/department scope must match. Invitation acceptance requires the same verified email and authenticated Supabase identity. The backend consumes the one-time invitation and attaches the approved role to the existing account ID; no second Auth user is created.
- The role assignment is committed in the central access-control schema, while the user's existing customer/client identity and product data remain intact. Public signup metadata does not grant privileges.
- Applied migration `20261126200000_public_identity_projection_and_role_invitations.sql` and `20261126210000_public_customer_workspace_default.sql` to the Barkalmo ecosystem Supabase project. Verified both migration records, the Auth trigger, role schema columns and the existing super-admin assignments. Configure the Auth confirmation sender and redirect allowlist as a separate provider step; API deployment and outbox delivery remain release gates.


## Phase 78 — Least-privilege public workspace handover

- New public Auth identities are projected into the central account store and receive the baseline `customer` role only when they have no active role assignment. The trigger deliberately ignores `raw_user_meta_data.account_type` for authorization.
- Existing identities without an active role receive only the same least-privilege customer role; existing staff and super-admin assignments are untouched.
- The shared workspace home reads only server-resolved roles and capabilities. A single authorized workspace is opened automatically; accounts with multiple authorized workspaces receive a selector; accounts without approved grants receive a safe unassigned state.
- Added tests for the customer landing path and for forged public metadata failing to grant staff/admin workspaces.
- Applied and verified migration `20261126210000_public_customer_workspace_default.sql`. The Auth trigger is installed. New signup behavior still requires the Supabase Auth provider settings and an end-to-end signup test; Render deployment and API adapter readiness remain separate gates.


## Phase 79 — Supabase Auth identity binding

- Corrected a critical integration gap: public Supabase Auth signups were projected into `identity_private.accounts`, but the gateway's active-identity check also requires a `supabase-auth` external identity link. Without that link, ordinary public signups could authenticate with Supabase but would be denied by the ecosystem gateway.
- Applied migration `20261126220000_supabase_auth_external_identity_projection.sql`. The Auth trigger now creates the external identity link using the immutable Supabase Auth user UUID, never an email-based match. Existing Auth users are backfilled idempotently.
- Verified the remote migration history, trigger definition, and that both existing Auth identities have active central identity links. Existing super-admin role assignments were not changed.
- New verified public signups now follow this chain: Auth user -> central account -> immutable provider-subject link -> baseline customer role (only if no active role already exists) -> server-resolved workspace.
- End-to-end public signup remains gated on Supabase Auth signup/confirmation settings, frontend environment configuration and live API/preview verification. Invitation delivery remains gated on provisioning the outbox worker and Resend environment secrets.


## Phase 80 — Invitation acceptance handover hardening

- Corrected the invitation sender's destination to `/accept-invitation.html`, the actual Vite multi-page entry. The previous `/accept-invitation` path did not match a built page and could leave recipients at a missing route.
- Added a regression test that runs a delivery batch, checks the generated HTTPS link path, confirms the one-time token remains in the URL fragment, and verifies the outbox row is settled as sent.
- The acceptance page retains the token in browser session storage while the invited user signs in, requires the same verified email, consumes the token through the authenticated API, and then links to the shared workspace resolver. The workspace resolver performs a fresh server-side access lookup after acceptance.
- GitHub Actions and Render deployment for the new correction are running; this phase is not considered live until the latest CI and deployments complete and the outbox worker is provisioned with the API's database URL, invitation encryption key, Resend API key, verified sender, and public app URL.
- No worker service or cron job has been created yet. Do not create one with missing/guessed secrets; configure it using the existing secret values in the Render dashboard or a secure shared environment group.


## Phase 81 — Cost-conscious invitation delivery runtime

- The invitation outbox worker now runs as a bounded polling loop inside the existing API process when all four invitation-delivery settings are present: `BARKALMO_INVITATION_ENCRYPTION_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `BARKALMO_PUBLIC_APP_URL`.
- The worker reuses the API's existing PostgreSQL pool and Resend sender. It claims outbox rows with row-level locking, skips locked rows, retries temporary failures with backoff, cancels expired invitations, and records sent/failed status without logging invitation tokens or email addresses.
- The loop does not overlap batches, catches failures, and stops before the database pool closes during graceful shutdown.
- This avoids creating a separate Render worker or introducing a new paid service. It is active only when the required settings exist; otherwise the API logs the names of missing settings and keeps serving requests.
- CI tests cover the sender, encrypted delivery link, polling loop and graceful stop. Live email delivery still requires the Render environment to contain valid existing secrets and a verified Resend sender. A successful deploy alone does not prove that an email was sent.
