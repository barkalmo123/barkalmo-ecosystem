# Central Barkalmo product SSO broker

The central authorization-code broker is deployed for its existing first-party clients. Barkalmo Connect's source registration and database allowlist migration are committed and the migration is applied, but the central API has not yet redeployed the Connect registration: Render currently reports `pipeline_minutes_exhausted`. Keep Connect SSO disabled until the central API deployment succeeds and the new broker version is live.

## Flow

1. The product creates a cryptographically random PKCE verifier and state, stores them in its own short-lived server/browser transaction, and sends the user to the central Account Centre with its registered `client_id`, exact `redirect_uri`, `state`, and S256 `code_challenge`.
2. After the user signs in, the Account Centre calls `POST /api/sso/authorize` with the central Supabase access token in the Authorization header. The API verifies the session using the existing trusted platform authenticator and issues a random, 90-second, single-use code.
3. The Account Centre redirects only to the exact callback URI registered for that product, with the code and original state.
4. The product backend calls `POST /api/sso/exchange` over TLS using HTTP Basic client authentication and sends the code, exact redirect URI, and PKCE verifier. The broker atomically consumes the code and returns the stable Barkalmo account ID, verified email/display name, and an authoritative `isSuperAdmin` boolean derived from active central role assignments.
5. The product maps that ID to its own account through an explicit verified account-link or onboarding flow, then creates its own secure product session. Product roles and permissions remain authoritative in that product.

## Configuration

Barkalmo Connect callback:
- `https://barkalmo-connect.onrender.com/api/auth/barkalmo/callback`

The Connect client values `BARKALMO_SSO_REDIRECTS__CONNECT` and `BARKALMO_SSO_CLIENT_SECRET__CONNECT` are saved on the central API service. The callback is allowlisted exactly; no wildcard is used. These values take effect only after a successful API deployment.

Unified directory callback URIs:
- Community Hub: `https://barkalmo-ecosystem-api.onrender.com/digital/community/auth/barkalmo/callback` and `https://barkalmo.co.ke/digital/community/auth/barkalmo/callback`.
- LMS School: `https://barkalmo-ecosystem-api.onrender.com/digital/lms-school/auth/barkalmo/callback` and `https://barkalmo.co.ke/digital/lms-school/auth/barkalmo/callback`.

The API-host callbacks are the verified Render path. The `barkalmo.co.ke` callbacks are allowlisted for the final root-domain cutover. Product `BASE_URL` / `APP_URL` values should use the matching `/digital/community` and `/digital/lms-school` paths.

Set these secrets/values on the central Ecosystem API service (never in browser builds):

- `BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB`: comma-separated exact HTTPS callback URIs listed above.
- `BARKALMO_SSO_CLIENT_SECRET__COMMUNITY_HUB`: high-entropy secret, at least 32 random bytes.
- `BARKALMO_SSO_REDIRECTS__LMS_SCHOOL`: comma-separated exact HTTPS callback URIs listed above.
- `BARKALMO_SSO_CLIENT_SECRET__LMS_SCHOOL`: high-entropy secret, at least 32 random bytes.

The Community Hub service also needs `BARKALMO_SSO_API_URL` (defaults to the current Ecosystem API Render URL), `BARKALMO_SSO_CLIENT_SECRET` (same secret as the central `COMMUNITY_HUB` value), and `BARKALMO_SSO_REDIRECT_URI` (comma-separated exact callback URIs registered above, if the product is served from more than one approved host). The LMS School service needs the corresponding variables with the `LMS_SCHOOL` secret and its exact callback URI. Set the account-centre URL in each product page’s `barkalmo-account-centre` meta tag to the deployed central Account Centre URL if it is not `https://barkalmo-ecosystem-preview.onrender.com/account.html`.

Apply migration `20261201120000_product_sso_authorization_codes.sql` to the central PostgreSQL database before enabling the endpoints. The authorization code table stores only SHA-256 hashes, expires after 90 seconds, and is consumed with one atomic DELETE. The raw code is never persisted. Migration `20261219150203_register_barkalmo_connect_product_sso.sql` registers Connect (and aligns the existing Careers source registration) without changing account records or Supabase Auth configuration.

## API

- `POST /api/sso/authorize` — central browser session; requires `Authorization: Bearer <central Supabase access token>`. JSON: `{ "productId", "redirectUri", "codeChallenge", "state" }`.
- `POST /api/sso/exchange` — product backend only; requires HTTP Basic credentials where username is the product ID (`community-hub` or `lms-school`). JSON: `{ "code", "redirectUri", "codeVerifier" }`. Browser-origin requests are rejected.

## Product integration status

- Community Hub has a central sign-in launcher, path-derived PKCE callback, server-side code exchange, and a unique Barkalmo account ID field on its existing users. Existing local accounts are linked only after the user has authenticated locally and completed the short-lived signed link confirmation. Its Render base URL and callback allowlist now use `/digital/community/`.
- LMS School has a central sign-in launcher, path-derived PKCE callback, server-side code exchange, and a separate `barkalmo_account_links` mapping table. School memberships, school roles and records continue to reference the original LMS user ID. Its Render app URL, CORS origins and callback allowlist now use `/digital/lms-school/`.
- Both products retain their existing local login as a one-time account-linking path. Once linked, central sign-in returns the existing product session. This PR does not merge local product databases or elevate product roles.
- Apply `products/lms-school/source/migrations/002_barkalmo_central_account_sso.sql` to the dedicated LMS Supabase project. Community Hub adds its nullable mapping column and unique index in its existing database initialization routine.
- The central broker migration is applied. Exact API-host and root-domain callback allowlists and matching high-entropy client secrets have been configured on the API and both product services; the LMS admin bridge URL and shared secret are also configured. The three services have redeployed successfully and their CI verification workflows pass. Secrets are stored only in Render environment variables, not in source control.

## Security and remaining integration

- Exact redirect allowlists; HTTPS only; no wildcards or open redirects.
- OIDC-style authorization code with PKCE S256, state binding, 90-second expiry and one-time use.
- Client secret comparison is constant-time. Secrets are server-side only.
- No role, email, or permission claims are copied from the identity provider.
- Product-specific roles, memberships, tenant boundaries and local operational records are not merged.
- Existing Community and LMS accounts must be linked only through a verified, explicit flow. Email matching alone is prohibited.
- Remaining acceptance: perform a real browser SSO sign-in on the API-host `/digital/` routes for both products, verify existing-account linking and new superadmin provisioning, test logout/session revocation, and confirm cookies, redirects and email links stay under the unified directory. Keep each product's local login as the recovery/account-linking path until those tests pass.
- The migration and API must be deployed/configured together. Connect's migration and secret configuration are ready, but the API deployment remains blocked by exhausted Render pipeline minutes. Connect therefore keeps its sign-in button disabled until the broker deploy is live.
