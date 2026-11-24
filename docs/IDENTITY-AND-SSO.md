# Identity and single sign-on

## Status

Architecture only. No identity provider is configured, no SSO flow is live, and
no user is authenticated by this document or the client-side modules.

## Ownership model

- The ecosystem may establish a common sign-in experience and pass a scoped,
  verifiable identity assertion to connected products.
- Each product remains responsible for its own roles, records, resource access,
  and server-side authorization.
- The Academy and LMS School remain distinct product areas. A shared identity
  does not combine their databases or grant identical permissions.
- Community Hub, Code Studio, Barkalmo AI, Hybrid Cyber Services, analytics,
  cybersecurity, careers, ordering, and investor services must receive only
  the scopes and claims they need.
- Existing product accounts must not be silently linked by matching email
  alone. Account linking requires a verified flow and an auditable user action.

## Recommended protocol

Use OpenID Connect on OAuth 2.0 Authorization Code flow with PKCE (S256) for
browser and installed clients. Prefer a backend-for-frontend where a product
needs secure server-side sessions. Do not use the implicit flow or place client
secrets in browser code.

Before enabling a provider:

1. Confirm the provider and its supported OIDC discovery metadata.
2. Register exact HTTPS redirect URIs and post-logout redirect URIs.
3. Enforce an allowlist; never accept arbitrary return URLs.
4. Validate signature, issuer, audience, expiry, nonce, state, and PKCE verifier.
5. Validate token algorithm against an explicit allowlist and rotate JWKS safely.
6. Map the stable issuer + subject pair to a product account; email is an
   attribute, not the identity key.
7. Define account linking, account recovery, session revocation, logout, and
   compromised-account procedures.
8. Keep access tokens short-lived and scoped. Do not store bearer tokens in
   localStorage or expose refresh tokens to browser JavaScript.
9. Enforce authorization in each product API; never trust client-supplied roles.
10. Log security events without logging passwords, tokens, or sensitive claims.

## Session contract

The frontend session envelope in `src/auth/session.js` carries subject,
issuer, audience, expiry, and optional display name and roles. It is a normalized
application contract, not a signed token and not proof of authentication.
A trusted server must validate the credential before issuing or returning it.

## Role model

The initial role/capability map in `src/auth/permissions.js` is a navigation
and UI hint. Product-specific authorization remains authoritative. Do not
assign ecosystem-wide administrator privileges merely because a user is an
administrator in one product.

## Provider adapter

`src/auth/identity-provider.js` defines the minimal adapter contract:
`getSession()`, `signIn()`, and `signOut()`. The default adapter fails closed.
A real provider must be selected and configured before any sign-in button or
SSO route is exposed.

## Explicit non-goals

This layer does not create a central password database, merge product databases,
automatically migrate accounts, issue tokens, validate JWT signatures in the
browser, or make existing Pory/Airtable, Render, or Community sessions
interoperable. Those require separately reviewed server-side integrations.
