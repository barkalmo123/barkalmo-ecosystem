# Shared Account API and Login Experience

Phase 14 adds provider-neutral authenticated account route declarations and a dispatch adapter. It does not select an identity provider or mount a production server.

## API surface

| Method | Path | Capability | Purpose |
|---|---|---|---|
| GET | `/v1/account` | `account:profile:read` | Read the authenticated account profile |
| PATCH | `/v1/account` | `account:profile:update` | Update display name only |
| POST | `/v1/account/identities/link` | `account:identity:link` | Link an additional provider identity |
| DELETE | `/v1/account/sessions/{sessionId}` | `account:sessions:revoke` | Revoke one account-owned session |
| POST | `/v1/account/sessions/revoke-all` | `account:sessions:revoke-all` | Revoke all sessions after recent re-authentication |

All routes require gateway authentication and product capability authorization. Account identity comes only from the verified gateway identity subject. Request JSON cannot choose an account ID.

## Registration and sign-in

The browser redirects to the approved identity provider for sign-in or registration. The provider owns credentials, MFA, verification and recovery. After the server validates the authorization response (including issuer, audience, signature, nonce/state and PKCE where applicable), the trusted callback adapter calls `completeVerifiedAccountRegistration` with its verified identity assertion. This helper is not a public browser endpoint.

For an existing user, the provider's verified immutable issuer/subject mapping resolves the same Barkalmo account. For a first-time user, registration creates/reuses the account under a unique database constraint. A verified email address is optional profile metadata and must never be used to auto-link accounts.

## Trust requirements

- `request.identity.subject` is supplied by the authenticated gateway, never request JSON.
- The gateway forwards optional `authenticationContext` and `verifiedIdentity` only from the trusted `authenticate` adapter result. The adapter must derive recent-authentication state from verified provider/session evidence and attach a newly linked identity only after its server-side callback has completed; never copy either value from request headers or JSON.
- `request.authenticationContext.recentlyAuthenticated` must be set by trusted server middleware based on provider/session evidence; never accept it from the body.
- `request.verifiedIdentity` for identity linking must be produced by a server-side provider callback/verifier; the API rejects identity assertions in browser JSON.
- The account dispatch adapter must be composed behind the existing gateway. Do not expose it directly to the internet.
- The capability repository must grant the five account capabilities to the appropriate authenticated account/session. Do not copy provider roles into Barkalmo authorization.
- Session revocation must invalidate refresh-token families and any server-side session cache. Access-token revocation needs provider support or short-lived tokens with revocation/version checks.
- The identity/account repository remains in the separate identity database project. Do not place account tables in merchant commerce or any product database.

## Existing Pory and product migration

The current Pory/Airtable login is not assumed to be an OIDC issuer or to provide reusable signed tokens. Do not silently trust Airtable records or link accounts by matching email. A supported SSO bridge must be demonstrated and security-reviewed before existing Pory users can enter Community Hub or other products without a second login. Keep Pory live until account continuity and product parity are verified and retirement is explicitly approved.

Each product continues to own its operational database. Products integrate through the shared account ID and explicit capability/API contracts, with product-scoped authorization.

## Tests and status

Tests are authored in `test/account-http.test.js` but have not been executed. The route definitions and dispatch adapter are source code only. No identity provider, callback endpoint, persistent account/session repository, capability store, cookies, CSRF protection, UI session or deployment is configured.

## Next gates

1. Approve an OIDC provider and callback design.
2. Implement identity/session repositories in the separate database project.
3. Add secure browser session cookies, CSRF protection, logout and recovery/MFA journeys.
4. Mount the gateway and account dispatch adapter with trusted capability and recent-authentication middleware.
5. Demonstrate Pory-to-SSO migration without email-only linking.
6. Run integration, security, cross-account isolation and product SSO tests in staging.
