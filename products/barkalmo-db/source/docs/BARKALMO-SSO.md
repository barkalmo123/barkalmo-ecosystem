# Sign in with Barkalmo Digital Platform (barkalmo.co.ke)

Adds **"Continue with Barkalmo Digital Platform"** to sign-in and sign-up, plus a **member perk**: organizations whose owner connects a Barkalmo account get **free database storage** (default 500 MB / 250,000 documents instead of 100 MB / 50,000), **+50 MB per enrolled course** (up to +250 MB), higher rate limits and more AI messages. The Account page links to the platform's courses.

> **Honest status — please read.** I do **not** know how barkalmo.co.ke implements its accounts, so I could not build against its real API. I implemented a **standard OpenID Connect / OAuth 2.0 client** and tested it against a mock that follows the standard. It works with the real platform **only if the platform exposes the endpoints below** (or you give me its real authentication details and I adapt the code). This has never run against barkalmo.co.ke.

## 1. What barkalmo.co.ke must provide (OIDC authorization-code flow)
| Item | Requirement |
|---|---|
| Authorization endpoint | `GET` with `response_type=code`, `client_id`, `redirect_uri`, `scope`, `state`, `code_challenge` + `code_challenge_method=S256` (PKCE), `nonce`. Authenticates the user (their existing Barkalmo login), then redirects to `redirect_uri?code=…&state=…` (or `?error=access_denied&state=…`) |
| Token endpoint | `POST` form: `grant_type=authorization_code`, `code`, `redirect_uri`, `client_id`, `client_secret`, `code_verifier`. Returns JSON `{access_token, token_type, id_token?}`. Errors: `{"error":"invalid_client"}` for bad credentials and `{"error":"invalid_grant"}` for a bad code (the `doctor` command relies on this) |
| Userinfo endpoint (recommended) | `GET` with `Authorization: Bearer <access_token>` → JSON claims |
| Discovery (optional) | `/.well-known/openid-configuration` with `issuer`, `authorization_endpoint`, `token_endpoint`, `userinfo_endpoint` |
| Client registration | one client for Barkalmo DB with redirect URI **`https://db.barkalmo.co.ke/auth/barkalmo/callback`** (and `http://localhost:3000/auth/barkalmo/callback` for local tests), `client_secret_post` authentication |
| HTTPS | all URLs https in production |

**Claims** (from userinfo and/or `id_token`):
| Claim | Required | Notes |
|---|---|---|
| `sub` | yes | stable unique user id (never reused) |
| `email` | yes | the user's email |
| `email_verified` | yes (`true`) | otherwise the sign-in is refused — unless you set `BARKALMO_SSO_TRUST_EMAIL=true` because the platform already verifies emails at sign-up |
| `name` | optional | display name |
| `courses` | optional | number of enrolled courses **or** an array of enrollments (also accepted as `enrolled_courses` / `courses_count`). Drives the storage bonus |
If an `id_token` is returned it is checked for issuer (when configured), audience, expiry and `nonce` (the platform must echo the nonce). Its signature is not re-verified because it arrives directly from the token endpoint over TLS (allowed by OIDC Core 3.1.3.7); the userinfo call adds a second, authenticated read.

Example userinfo response:
```json
{ "sub": "usr_10482", "email": "amina@example.com", "email_verified": true, "name": "Amina K", "courses": 3 }
```

## 2. Configuration
| Variable | Meaning |
|---|---|
| `BARKALMO_SSO_CLIENT_ID`, `BARKALMO_SSO_CLIENT_SECRET` | credentials from the platform (both or neither) |
| `BARKALMO_SSO_ISSUER` | e.g. `https://barkalmo.co.ke` — endpoints are discovered. **Or** set the explicit URLs below |
| `BARKALMO_SSO_AUTH_URL`, `BARKALMO_SSO_TOKEN_URL`, `BARKALMO_SSO_USERINFO_URL` | explicit endpoints (use if there is no discovery document) |
| `BARKALMO_SSO_SCOPE` | default `openid email profile` |
| `BARKALMO_SSO_TRUST_EMAIL` | default `false` |
| `BARKALMO_PLATFORM_URL` | default `https://barkalmo.co.ke` (links on the Account page) |
| `BARKALMO_COURSES_URL` | where "Browse and enroll in courses" points (defaults to the platform URL — set the real courses page) |
| `MEMBER_LIMITS_JSON` | override the perk, e.g. `{"maxStorageBytes":1073741824,"maxDocuments":500000}` |
| `MEMBER_COURSE_BONUS_MB` / `MEMBER_COURSE_BONUS_MAX_MB` | default 50 / 250 |
Then run `npm run doctor`: it prints the exact redirect URI and checks that the platform accepts your client ID + secret.

## 3. How it behaves
* **Sign up / sign in** with the platform: creates (or finds) a Barkalmo DB account matched by the platform `sub`, then by verified email. New accounts get an organization (name from the sign-up form or "<name>'s organization") that follows `REGISTRATION_MODE`.
* **Connect later:** a user who signed up with email/password or Google/GitHub can open *Account → Connected accounts → Connect* to attach their Barkalmo account (any provider can be connected this way). A platform account already connected to another user is refused.
* **The perk belongs to the organization and follows its *owner's* connected account**; team members connecting theirs do not grant it. It is refreshed (course count included) each time the owner signs in with the platform; it never lowers the standard limits; limits an administrator sets on the organization override it.
* Account linking by email follows the same rule as Google/GitHub: if a never-confirmed password account exists for that email, its password is discarded when the real owner signs in through the platform.
* Perk interpretation: "free database storage when they create a project" is implemented as a higher free tier for member organizations, usable as soon as they create projects. There is no payment involved.

## 4. Not built (needs the platform's cooperation or your decision)
* Listing or enrolling in courses **inside** Barkalmo DB (only a link and the course count are used); no webhook when enrollments change (the count refreshes at the member's next sign-in); no "sign in to the platform with a Barkalmo DB account" (reverse direction); no unlinking screen (an administrator can adjust limits).
* If barkalmo.co.ke cannot offer OIDC/OAuth 2.0, tell me what it does offer (custom token, session cookie, API…) and I will adapt the provider module.
