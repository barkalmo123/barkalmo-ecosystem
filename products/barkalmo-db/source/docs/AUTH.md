# Sign-in: email + password, Google, GitHub (v0.3)

Customers can **sign up and sign in** with email + password, Google, or GitHub.
**Email + password accounts must confirm their email address before the first sign-in.** Google/GitHub accounts are treated as confirmed because the provider has verified the address (accounts whose provider email is unverified are refused).
Administrators still sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` (no social login for the admin console).

> **Honest status:** the whole flow is tested end-to-end against a *local mock* of Google/GitHub and a *local fake SMTP server*
> (see `test/auth.test.js`, `test/mailer.test.js`, and the browser test). It has **not** been run against the real Google, GitHub or any real
> mail provider, because the build environment has no internet. Provider URLs/parameters follow their public documentation; verify with a real test account before launch.

## 1. How it works
**Email signup:** `POST /auth/register` → account created *unconfirmed* → email with a single-use link `PUBLIC_URL/portal#/confirm/<token>` (valid 24 h; only a hash of the token is stored; the token sits in the URL *fragment*, so it is not sent to servers or logged) → the portal calls `POST /auth/confirm` → user can sign in.
Link scanners that pre-open emails cannot consume the token, because confirming needs the portal's POST, not a plain GET.
Sign-in before confirming returns `403 EMAIL_NOT_VERIFIED` (only after the password was correct, so addresses are not revealed). *Resend* and *Forgot password* always answer the same generic message and are rate-limited (per IP and 5 emails/hour/account).
**Forgot/reset password:** emailed single-use link (60 min). Resetting also confirms the address and signs out all older sessions.
**Google / GitHub:** authorization-code flow with PKCE (S256) and a random `state` bound to the browser by an HttpOnly cookie; Google also gets a `nonce`, and the `id_token` is checked for issuer, audience, expiry, nonce and `email_verified` (it is received straight from Google's token endpoint over TLS, which OIDC allows in place of re-checking the signature).
After the callback the browser gets a *one-time code* (60 s) that the portal exchanges for the session — no session token ever appears in a URL.
**Account linking:** if the provider's verified email matches an existing account, the provider is linked to it. If that existing account was **never confirmed**, its password is discarded first (so someone who pre-registered a victim's address cannot keep access); the real owner can set a password later with *Forgot password*.
New social users get a new organization (name from the sign-up form, or "<name>'s organization") and follow `REGISTRATION_MODE` (approval/open/closed). Existing users can always sign in unless suspended.
Team members added by an owner/admin also receive a confirmation email; an administrator can *Mark email confirmed* (Organizations → Members) when email cannot be delivered.

## 2. Required settings
| Variable | Notes |
|---|---|
| `PUBLIC_URL` | e.g. `https://db.barkalmo.co.ke`. Used in emails and OAuth redirect URIs. **Required (https) in production.** |
| `MAIL_TRANSPORT` | `smtp` or `resend` (production). `console` prints emails in the terminal — development only; the server **refuses to start in production** with `console` while confirmation is required. |
| `MAIL_FROM` | e.g. `Barkalmo DB <no-reply@barkalmo.co.ke>` — an address on a domain verified with your email provider. |
| `REQUIRE_EMAIL_CONFIRMATION` | default `true`. `false` = accounts usable immediately (local testing only). |

### Email provider
* **SMTP**: `SMTP_HOST`, `SMTP_PORT` (587 STARTTLS, or 465 + `SMTP_SECURE=true`), `SMTP_USER`, `SMTP_PASS`. The server refuses to send credentials unencrypted (except to loopback) and validates certificates.
* **Resend** (HTTPS API): `MAIL_TRANSPORT=resend`, `RESEND_API_KEY`. Use this if your host blocks outbound SMTP ports — Render has restricted SMTP on some plans, so check its current policy for your plan.
* For deliverability add your provider's **SPF, DKIM and DMARC** DNS records for the `MAIL_FROM` domain; otherwise confirmation emails may land in spam.
* Sending is best-effort with no queue/retry: if the provider is down, registration still succeeds, the user is told the email could not be sent, and *Resend confirmation* works later. Failures are in the audit log (`email.send_failed`).

### Google
1. Google Cloud Console → *APIs & Services* → **OAuth consent screen** (configure app name, support email, authorized domain `barkalmo.co.ke`).
2. *Credentials* → **Create credentials → OAuth client ID → Web application**.
3. **Authorized redirect URI:** `https://db.barkalmo.co.ke/auth/google/callback` (add `http://localhost:3000/auth/google/callback` for local testing).
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Scopes used: `openid email profile`. While the consent screen is in *Testing* mode only listed test users can sign in; publish it for the public.
### GitHub
1. GitHub → *Settings → Developer settings → OAuth Apps → New OAuth App*.
2. **Authorization callback URL:** `https://db.barkalmo.co.ke/auth/github/callback`. GitHub allows one callback per app, so create a separate app for local testing.
3. Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. Scopes: `read:user user:email` (needed to read the *verified* primary email). Users with no verified email on GitHub are refused.
A provider's button appears only if **both** its values are set; the server fails to start if only one is.

## 3. Local development
`npm start` with the defaults prints each email (including the confirmation link) in the server terminal (`MAIL_TRANSPORT=console`). Copy the link into the browser. For Google/GitHub locally, use the localhost redirect URIs above.

## 4. Hardening added since the first version
* Sign-up with an address that already has an account is indistinguishable from a normal sign-up (when confirmation is required); the owner gets an informational email, throttled to one per 10 minutes.
* Undeliverable emails are retried automatically (1, 5, 15, 60 min, 4 h; up to 5 attempts / 24 h). A token that was never delivered is deleted so retries do not use up the 5-per-hour limit.
* Two sign-ins in flight (two tabs) work: the browser's state cookie holds up to 5 states.
* `npm run doctor` verifies your SMTP login and your Google/GitHub client ID + secret against the real providers and can send a test email.

## 5. Known limitations of this authentication layer
* No bounce/complaint handling; no change-email flow; no account deletion or provider *unlink* UI; one organization per user.
* No MFA/2FA, and no CAPTCHA (rate limits only).
* Provider logins are not rate-limited per *account* (only per IP).
* Pending OAuth states and one-time codes are held in memory: a restart during a sign-in makes that attempt fail (the user simply retries).
* Social sign-in links accounts by the provider's *verified email*; if a provider ever asserted a wrong verified email, the wrong account could be linked. Both providers verify emails, but this is a trust decision you should know about.
* Email addresses are matched case-insensitively but not canonicalized (Gmail dots/plus-aliases are distinct).
* Real-provider behavior was never exercised from the build environment: run the doctor and sign in once with real accounts after deploying.
