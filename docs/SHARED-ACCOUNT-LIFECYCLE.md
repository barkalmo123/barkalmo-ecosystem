# Shared Account Lifecycle Service

This milestone adds provider-neutral account lifecycle domain logic. It does not implement credential storage, password handling, provider redirects, email delivery, browser cookies, an identity database, or production routes.

## Security boundary
The identity provider owns credentials, MFA, email/phone verification, recovery challenges and protocol sessions. The server-side provider adapter must verify an external identity before passing `verifiedIdentity` to this service. Never construct this object from browser request JSON.

## Operations
- `register({ verifiedIdentity, profile })`: creates or reuses an account by the immutable verified `issuer + providerSubject` pair. Verified email is optional profile metadata, never a linking key. No password is accepted or stored.
- `getProfile({ accountId })`: returns a narrow allowlisted profile for an active account.
- `updateProfile({ accountId, displayName })`: validates a display name and records an audit event.
- `linkIdentity({ accountId, recentAuthentication, verifiedIdentity })`: requires recent re-authentication and a verified external identity; the repository must enforce uniqueness atomically and reject a link already owned by another account.
- `revokeSession({ accountId, sessionId })`: account-scoped session revocation.
- `revokeAllSessions({ accountId, recentAuthentication })`: requires recent re-authentication and revokes every session for the account.

## Repository contracts
The injected account repository implements:
- `createOrGetByExternalIdentity({ issuer, providerSubject, displayName, verifiedEmail, createdAt })`
- `getAccount(accountId)`
- `updateProfile({ accountId, displayName, updatedAt })`
- `linkExternalIdentity({ accountId, issuer, providerSubject, linkedAt })`

The session repository implements:
- `revoke({ accountId, sessionId, revokedAt })`
- `revokeAllForAccount({ accountId, revokedAt })`

Implementations must use transactions/unique constraints for identity linking and idempotent account creation. Session revocation must invalidate refresh-token families and any server-side session cache. Access-token revocation depends on provider support or short token lifetimes plus a revocation/version check.

## Database boundary
Do not add these tables to the merchant commerce schema or a product database. The shared account store belongs to the dedicated identity/database project, with its own migrations, backup policy, encryption, access controls and operational ownership. This repository contains the service contract only. No database migration is applied or proposed here.

## Tests and status
`test/account-lifecycle.test.js` covers verified registration, safe profile reads, profile validation, verified linking, account-scoped revocation and recent-authentication requirements. Tests are authored but not executed. The domain service is not mounted to an HTTP server.

## Not yet implemented
- OIDC provider selection and credential lifecycle.
- Persistent account and identity-link repository.
- Persistent session/refresh-token store.
- Email/phone verification delivery and recovery.
- MFA/passkeys.
- HTTP endpoints and secure cookie/CSRF policy.
- Account linking UI, profile UI and account settings.
- Product-by-product SSO adoption and migration.
