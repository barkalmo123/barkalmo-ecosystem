# Central Barkalmo product SSO broker

This implementation adds the authorization-code broker used by first-party products. It is a backend foundation, not a claim that Community Hub or LMS has already migrated.

## Flow

1. The product creates a cryptographically random PKCE verifier and state, stores them in its own short-lived server/browser transaction, and sends the user to the central Account Centre with its registered `client_id`, exact `redirect_uri`, `state`, and S256 `code_challenge`.
2. After the user signs in, the Account Centre calls `POST /api/sso/authorize` with the central Supabase access token in the Authorization header. The API verifies the session using the existing trusted platform authenticator and issues a random, 90-second, single-use code.
3. The Account Centre redirects only to the exact callback URI registered for that product, with the code and original state.
4. The product backend calls `POST /api/sso/exchange` over TLS using HTTP Basic client authentication and sends the code, exact redirect URI, and PKCE verifier. The broker atomically consumes the code and returns the stable Barkalmo account ID.
5. The product maps that ID to its own account through an explicit verified account-link or onboarding flow, then creates its own secure product session. Product roles and permissions remain authoritative in that product.

## Configuration

Set these secrets/values on the central Ecosystem API service (never in browser builds):

- `BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB`: comma-separated exact HTTPS callback URIs.
- `BARKALMO_SSO_CLIENT_SECRET__COMMUNITY_HUB`: high-entropy secret, at least 32 random bytes.
- `BARKALMO_SSO_REDIRECTS__LMS_SCHOOL`: comma-separated exact HTTPS callback URIs.
- `BARKALMO_SSO_CLIENT_SECRET__LMS_SCHOOL`: high-entropy secret, at least 32 random bytes.

Apply migration `20261201120000_product_sso_authorization_codes.sql` to the central PostgreSQL database before enabling the endpoints. The authorization code table stores only SHA-256 hashes, expires after 90 seconds, and is consumed with one atomic DELETE. The raw code is never persisted.

## API

- `POST /api/sso/authorize` — central browser session; requires `Authorization: Bearer <central Supabase access token>`. JSON: `{ "productId", "redirectUri", "codeChallenge", "state" }`.
- `POST /api/sso/exchange` — product backend only; requires HTTP Basic credentials where username is the product ID (`community-hub` or `lms-school`). JSON: `{ "code", "redirectUri", "codeVerifier" }`. Browser-origin requests are rejected.

## Security and remaining integration

- Exact redirect allowlists; HTTPS only; no wildcards or open redirects.
- OIDC-style authorization code with PKCE S256, state binding, 90-second expiry and one-time use.
- Client secret comparison is constant-time. Secrets are server-side only.
- No role, email, or permission claims are copied from the identity provider.
- Product-specific roles, memberships, tenant boundaries and local operational records are not merged.
- Existing Community and LMS accounts must be linked only through a verified, explicit flow. Email matching alone is prohibited.
- Community Hub and LMS still need their callback endpoints, client-side PKCE launchers, explicit existing-account linking/onboarding, central logout integration, and ecosystem design-system migration. Do not remove their old login until these product-side changes and staging tests are complete.
- The migration and API must be deployed/configured together. Until secrets, callback allowlists and the database migration are installed, the broker fails closed and product SSO is unavailable.
