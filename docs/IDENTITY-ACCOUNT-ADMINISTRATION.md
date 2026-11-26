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
