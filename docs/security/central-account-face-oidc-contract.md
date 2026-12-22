# Barkalmo Face Authentication — Supabase OIDC integration contract

## Decision

Use a dedicated Barkalmo Face Authentication service as a custom OpenID Connect (OIDC) identity provider for Supabase Auth. This preserves the existing Supabase email/password, email-link, and recovery methods. Face recognition is an additional opt-in sign-in route.

Supabase custom OIDC provider support must be verified in the target project's dashboard before implementation is enabled. This document is an integration contract, not a claim that a provider has been configured.

## Trust boundaries

1. The browser captures a camera challenge over HTTPS and sends the capture to the face service. Browser code never decides whether a face matches.
2. The face service validates the challenge, performs presentation-attack/liveness checks and face matching, and resolves a single active credential to the existing Barkalmo account subject.
3. The face service acts as an OIDC issuer. It does not create Supabase access tokens, refresh tokens, or user sessions itself.
4. Supabase Auth validates the OIDC authorization response and issues the normal Supabase session.
5. Barkalmo products continue to trust only the existing verified Supabase-backed central account session and product SSO boundary.

## OIDC protocol requirements

The issuer must provide HTTPS endpoints and publish a standards-compliant discovery document at:

- `/.well-known/openid-configuration`
- `/jwks.json` (or the `jwks_uri` advertised by discovery)

The issuer must implement the endpoints and metadata required by the selected Supabase custom OIDC configuration, including authorization, token, and JWKS. UserInfo may be provided if required by the selected claims configuration.

Authorization must use Authorization Code Flow with PKCE (S256). Enforce:

- exact allowlisted redirect URIs;
- registered client identity and permitted response type;
- mandatory state and nonce validation;
- PKCE verifier/challenge binding;
- one-use, short-lived authorization codes stored only as hashes;
- issuer, audience, subject, expiry, issued-at, and nonce validation;
- asymmetric ID-token signing (for example RS256 or ES256) with a published `kid`;
- key rotation with overlapping published verification keys;
- TLS, strict CORS, CSRF protection, rate limits, and safe error responses.

Never accept an identity assertion from the browser based on a client-supplied match score. Never accept a Supabase JWT created by the face service.

## Identity mapping and claims

- The OIDC `sub` must map to the immutable existing Barkalmo Central Account / Supabase Auth user UUID. Do not use mutable email as the primary identity key.
- The issuer must only issue an ID token after the face broker has verified a live capture and a unique active enrolled credential.
- Claims must be minimal. Include only the claims required by the configured Supabase custom OIDC provider and the account's identity mapping.
- The token must contain the exact issuer, audience, expiry, issued-at, and nonce values required by OIDC and the Supabase provider.
- The Supabase role claim must be set only as required by the Supabase custom OIDC integration (normally `authenticated` for a regular signed-in account); never derive privileged database roles or Superadmin privileges from face recognition.
- Existing account status, permissions, and role assignments remain authoritative in the current central identity and access-control tables.

## Broker-to-issuer handoff

The existing face broker returns a one-time opaque code from `sessionIssuer.issueOneTimeCode()`. The production issuer adapter must:

1. Bind the code to the broker challenge, nonce, resolved account UUID, registered OIDC client, exact redirect URI, PKCE challenge, and a maximum 60-second expiry.
2. Store only a cryptographic hash of the code.
3. Atomically consume it exactly once at token exchange.
4. Reject mismatched, expired, replayed, revoked, or incorrectly bound codes.
5. Issue a signed OIDC ID token only after the atomic consume succeeds.
6. Never expose the internal broker code or account UUID in URLs, logs, or analytics beyond the standard OIDC protocol fields required by the provider.

The broker challenge and OIDC nonce must be linked server-side. The issuer must not trust a nonce supplied by the browser after the face match.

## Supabase configuration and rollout

Configuration is a controlled dashboard and deployment task, not a database migration. Before configuring production:

- confirm custom OIDC provider availability for the target Supabase project and plan;
- register the dedicated issuer URL, client ID, scopes, and exact redirect configuration;
- confirm the provider's expected claim names and required role claim in the current Supabase dashboard/documentation;
- add issuer signing keys and secrets only through approved secret management;
- test the flow in a separate non-production Supabase project first;
- verify the returned session using the existing Supabase browser client and existing account authorization middleware;
- confirm normal email/password and recovery still work when the face provider is unavailable.

Do not add production environment variables, database tables, migrations, provider configuration, or enable a feature flag until the issuer, storage, inference, and privacy/security reviews are complete.

## Security and privacy release gates

- Independently evaluate face recognition and presentation-attack detection model licences and performance.
- Measure false acceptance, false rejection, demographic performance, and attack resistance using a documented test protocol.
- Encrypt templates with envelope encryption; keep keys outside the database; support rotation and verified deletion.
- Store no raw face frames after in-memory processing.
- Implement per-account, per-network, and per-challenge throttling and abuse monitoring.
- Provide consent, retention, deletion, revocation, account recovery, and incident response.
- Require independent step-up verification for payment, withdrawal, credential changes, and Superadmin actions.
- Complete applicable Kenya Data Protection Act/privacy review before collecting real biometric data.

## Known test status

The face broker tests are included in the repository's `test:platform` script and therefore run in the Barkalmo platform CI workflow. The research-only Python tests run in the separate Face engine research workflow. On the preceding PR head, the face-engine research, ecosystem verification, Barkalmo AI integration, and platform workflows all completed successfully. Any later commit must pass its own CI run before it is treated as validated. These tests verify software contracts only; they do not validate a real recognition model, PAD performance, privacy compliance, or production identity-provider configuration.
