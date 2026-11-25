# Shared Identity Repository Contract

This is a storage-neutral interface contract for the **separate Barkalmo identity/database project**. It is not a migration, database implementation, or permission to merge identity records into product databases.

## Required atomic guarantees

1. The issuer + providerSubject pair identifies exactly one external identity mapping globally.
2. One active external identity mapping resolves to exactly one stable accountId.
3. Account creation and the first identity mapping commit atomically.
4. Linking an identity and uniqueness validation commit atomically.
5. A provider identity already linked to a different account is never reassigned implicitly.
6. Session refresh-token rotation consumes the previous token once and creates its replacement atomically.
7. Session revocation and account-wide revocation are durable and visible to all API instances.
8. Audit events are append-only; failed security actions are auditable without storing secrets.

## Account repository

- createOrGetByExternalIdentity({ issuer, providerSubject, displayName, verifiedEmail, createdAt })
  - Unique lookup on normalized issuer + exact provider subject.
  - If found, return the existing active account; do not change its account ID.
  - If absent, atomically create account + identity mapping.
  - Return { accountId, created }.
  - Reject suspended/closed/pending accounts according to lifecycle policy; never create a duplicate mapping.
- getAccount(accountId) — return only lifecycle-service fields.
- updateProfile({ accountId, displayName, updatedAt }) — allowlisted profile mutation only.
- linkExternalIdentity({ accountId, issuer, providerSubject, linkedAt }) — atomic unique insert; typed conflict on collision.
- countActiveIdentities({ accountId }) — optional future unlink safety check; not currently used.

## Session repository

- create({ sessionId, accountId, refreshTokenHash, createdAt, expiresAt, authenticationTime, authenticationMethod })
- findActiveByRefreshTokenHash(hash) — never return raw tokens.
- rotate({ oldSessionId, newSession, consumedAt }) — atomic one-time rotation, rejecting replay.
- revoke({ accountId, sessionId, revokedAt }) — account-scoped.
- revokeAllForAccount({ accountId, revokedAt }) — atomic or transactionally consistent account-wide invalidation.
- listActiveForAccount({ accountId, limit, cursor }) — metadata only, no secrets.

## Audit repository

- append(event) — append-only, server-generated event ID and timestamp.
- listForAccount({ accountId, limit, cursor }) — restricted to authorized support/security workflows.

## Data separation

The identity database owns only shared account identity, verified external identity links, central sessions, and identity-security audit events. It does not own merchant storefronts, payments, orders, Academy or LMS learner records, Community Hub groups/messages, Code Studio projects, Careers applications, or other product business records.

Products retain their own databases and authorization/resource policies. They consume the stable Barkalmo account ID through authenticated APIs and product-scoped capability checks. Do not copy a product's full user table into the identity store.

## Security rules

- No passwords or provider credentials are copied into Barkalmo product databases.
- Never link accounts by email equality.
- Hash refresh tokens with a modern cryptographic strategy; use a high-entropy opaque token. Keep hashing secrets outside the database.
- Never persist raw access tokens, refresh tokens, OTPs, recovery codes or authorization codes.
- Revoke token families on replay, suspected compromise or account-wide logout.
- Use server-side transactions/unique constraints; application-only check-then-insert is insufficient.
- Encrypt backups and restrict operational access. Audit privileged reads and mutations.
- Define retention and deletion policies before production; preserve legally required security audit records.

## Integration status

The ecosystem repository contains this contract and JSON record schemas only. The separate database repository is not currently available through the connected GitHub installation, so no files have been written to that project and no database engine or schema has been assumed. The identity project must implement this interface using its own storage engine and transaction model.
