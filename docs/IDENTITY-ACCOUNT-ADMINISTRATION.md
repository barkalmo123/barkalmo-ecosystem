# Shared identity account administration

## Scope
This module administers shared identity accounts only. It does not move or merge Careers, Community Hub, Academy, LMS, Code Studio, merchant, finance or other product records into the identity store.

## Endpoints
All endpoints require a verified gateway identity. The gateway splits the namespace into `admin-account-directory` (`GET`, `admin:accounts:read`) and `admin-account-administration` (`POST`/`PATCH`/`DELETE`, `admin:accounts:manage`). The domain service independently repeats the read/manage checks; route admission is not a substitute for service authorization.

- `GET /v1/admin/accounts?q=&status=&limit=&cursor=` — safe account directory projection.
- `POST /v1/admin/accounts/invitations` — body `{email, displayName, reason}`; creates a pending account and invitation then enqueues delivery through a transactional outbox.
- `PATCH /v1/admin/accounts/:accountId/status` — body `{status, reason}`; statuses are active, suspended or closed.
- `POST /v1/admin/accounts/:accountId/identities` — body `{provider, providerAssertion, reason}`; the assertion must be one-time, cryptographically verified, audience-bound and bound to the target account. The verified provider subject is extracted server-side and the assertion is consumed transactionally.
- `DELETE /v1/admin/accounts/:accountId/identities/:linkId` — body `{reason}`; identity recovery policy must ensure another safe authentication path remains.
- `GET /v1/admin/accounts/:accountId/security-history?limit=` — bounded security event history.

## Security requirements
- Account identity comes only from the verified gateway subject; request bodies cannot choose the actor.
- Read and mutation capabilities are checked independently at both gateway admission and the domain-service boundary. The directory route cannot invoke mutation methods, and the mutation route cannot invoke directory reads. UI visibility is not authorization.
- Directory responses use an explicit safe projection and never expose password hashes, session tokens, invitation tokens, provider access tokens or recovery secrets.
- Invitation delivery is queued transactionally. The identity adapter must generate a high-entropy, single-use token, store only a secure hash, enforce expiry and rate limits, and deliver through an outbox worker. The token is never returned to this API.
- Account email is not used to automatically link external identities. Linking requires an independently verified provider subject and uniqueness checks.
- Suspension and account closure revoke active sessions. Status changes require an injected policy to protect privileged/system accounts and avoid disabling the final recovery administrator. Closing accounts is terminal in this endpoint.
- Unlinking an external identity requires a policy check that prevents account lockout.
- Every mutation requires a reason and writes an audit record in the same durable transaction.
- Security history is bounded and must be scoped to the requested account. Avoid exposing sensitive IP/device details; return only approved risk labels and safe metadata.

## Transactional identity adapter
The service is adapter-driven. The repository must implement transaction, account search/projection, account creation, invitation creation/outbox enqueue, status transition policy, session revocation, provider-subject verification, external-identity uniqueness/link/unlink policy, security history and mandatory audit persistence. Database constraints must enforce unique normalized account email, unique provider+subject, invitation one-time use, and concurrency-safe account status changes.

## Workspace
`admin-accounts.html` and `src/admin/accounts.js` provide the account directory, invitation queueing, status changes and security-history view. The page obtains an access token from `window.barkalmoAuth.getAccessToken()`; it does not persist credentials. External identity linking is intentionally not exposed as a free-text UI operation because a provider subject must first be cryptographically verified by the identity provider adapter.

## Not live yet
The host must configure the identity repository, token verifier, trusted capability resolver, provider verification adapter, transactional outbox worker, session revocation, audit storage and dispatcher composition. No identity database migration or provider login configuration is included. Tests are authored but not executed. Render currently deploys the repository automatically on `main`, but a successful deploy does not prove the account workflows or their database adapters are operational.


## Public registration and later role activation

- Public users may self-register with email/password as a customer or business client through the shared account portal. Supabase Auth owns credentials and email verification; the browser never writes privileged role assignments.
- The selected public account category is submitted only as descriptive user metadata. It is not an authorization claim and must never grant staff, finance, management, authority or administrator capabilities.
- Staff and authority invitations are a separate privileged onboarding flow. The intended behavior is to target an already existing customer/client identity by verified email, then attach the approved role to that same account after one-time invitation acceptance. It must not create a duplicate login or replace the user's existing identity.
- Current limitation: the existing invitation repository was originally designed around pending invited accounts and does not yet fully implement role invitations for an already-active self-registered account. That backend/database workflow, audit trail, role assignment and invitation email acceptance must be completed and tested before promising that an existing account can activate a staff/authority role end to end.
- The public registration UI and browser Supabase Auth bridge are implemented; live signup still depends on enabling Supabase email signups, configuring the confirmation-email sender and allowing the /login.html redirect URL in Supabase Auth settings.


## Existing-account role invitations (Phase 77)

- Supabase Auth user creation and email-verification updates are projected into `identity_private.accounts` by a server-side trigger; pre-existing Auth users are backfilled. Unverified identities remain `invited`; verified identities become `active`.
- Administrators can issue a separate role invitation to an already-existing, active, email-verified account using `POST /v1/admin/accounts/role-invitations` with the email, role key, optional department and audit reason. The operation requires `admin:accounts:manage`.
- The role must exist, must not be system-managed, and its global/department scope must match. Invitation acceptance requires the same verified email and authenticated Supabase identity. The backend consumes the one-time invitation and attaches the approved role to the existing account ID; no second Auth user is created.
- The role assignment is committed in the central access-control schema, while the user's existing customer/client identity and product data remain intact. Public signup metadata does not grant privileges.
- Migration `20261126200000_public_identity_projection_and_role_invitations.sql` must be applied to the Barkalmo Ecosystem Supabase project before this flow is live. Configure the Auth confirmation sender and redirect allowlist as a separate provider step.
