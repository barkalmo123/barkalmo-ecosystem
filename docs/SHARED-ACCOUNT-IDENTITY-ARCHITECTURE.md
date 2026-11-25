# Barkalmo Shared Account and Identity Federation

**Provider-neutral source foundation. No identity provider, account database, login screen, email verification, OAuth redirect, or production session has been configured or deployed.**

## Architecture decision
Barkalmo uses one stable ecosystem account identity across products, while each product remains responsible for its own membership, roles, permissions, records and resource access.

The shared identity service maps a verified external identity pair `(issuer, subject)` to a stable Barkalmo `accountId`. The gateway uses that stable account ID as `identity.subject`. A product never trusts an email address, display name, browser role, or arbitrary account ID submitted in a request.

## Authentication versus authorization
- **Authentication:** a vetted OIDC/JWT library verifies signature, issuer, audience, expiry and token validity. The new adapter also checks the verified issuer against an explicit allowlist, audience, subject, expiry and optional not-before time.
- **Account resolution:** the trusted account repository maps the immutable issuer/subject pair to an active Barkalmo account. Unknown, suspended, closed or pending accounts fail closed.
- **Authorization:** product capabilities are read from a trusted server-side authorization repository using account ID + product ID + capability. Every required route capability must be granted.
- **Product data:** products still enforce their own tenant, ownership, membership, class/group, merchant and resource-level rules. Shared login is not a universal access pass.

## New implementation
- `src/auth/shared-identity-gateway.js`: provider-neutral gateway adapters. The verifier is injected; account status and capabilities come from server-side repositories. Token email/roles are intentionally ignored.
- `contracts/shared-account.schema.json`: stable ecosystem account envelope.
- `contracts/external-identity-link.schema.json`: immutable provider identity mapping.
- `contracts/product-membership.schema.json`: product-scoped membership/capability record.
- `test/shared-identity-gateway.test.js`: issuer/audience/expiry, suspended/unlinked account, token role non-elevation, product capability and verifier-failure tests.

## Account linking safety
Never automatically merge accounts because their email strings match. Linking a second identity requires:
1. An already authenticated active Barkalmo account.
2. Recent re-authentication of that account.
3. A fresh verification challenge for the new identity provider.
4. A uniqueness check that the new issuer/subject is not linked elsewhere.
5. An audited, atomic link operation and a recovery path.

Unlinking must not strand an account without a usable sign-in method. Recovery and high-risk account changes should require stronger verification. The link/unlink management API is not implemented in this milestone.

## Product boundaries
- Business E-shops receives the stable account ID but still owns merchant/customer roles and order access.
- Academy and LMS School remain separate products; shared login does not merge learner records, enrolments, grades, or databases.
- Community Hub retains its own group memberships, privacy rules and moderation.
- Code Studio retains project/workspace permissions.
- Barkalmo AI, Careers, Ordering, Investor Platform, Hybrid Cyber and other products retain their own resource and entitlement policies.
- Existing products can adopt the same identity issuer through explicit adapters. No automatic migration or account merge is performed.

## Identity provider selection remains open
The repository does not yet select an OIDC provider. Before configuration, compare supported OIDC/OAuth2 features, custom domain support, verified email/phone, MFA/passkeys, account recovery, session revocation, data residency, pricing, availability in Kenya and integration with existing product accounts. Do not hard-code provider-specific URLs or keys until the choice is approved.

## Required production components
- Approved OIDC identity provider and vetted server-side JWT verifier.
- Persistent account + external identity-link repository with unique `(issuer, provider_subject)`.
- Persistent product membership/capability repository.
- Secure login, registration, email/phone verification, MFA and recovery flows.
- Refresh-token rotation/session revocation strategy and secure browser cookie/session handling.
- Audit trail for login, account linking, suspension and permission changes.
- Gateway composition using `createSharedIdentityGatewayAdapters`.
- Rate limiting, CSRF protection for cookie-authenticated browser flows, redirect URI allowlists, secure cookie flags and security monitoring.

## Tests and status
The adapter tests are authored but not executed in this environment. No OIDC provider, database adapter, account UI, browser session or product migration has been connected. Existing gateway routes remain source definitions until mounted in a deployed runtime.

## Next
Implement the shared account persistence contract and secure account lifecycle endpoints (registration, verified identity linking, profile and session revocation), after the identity provider is selected. Keep provider credentials and identity storage in the dedicated identity service rather than mixing them into product databases.
