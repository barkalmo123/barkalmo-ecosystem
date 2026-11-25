# Render and Supabase backend connection

## Verified accounts and project

- Supabase organization: **Barkalmo ecosystem**
- Supabase project: **Barkalmo123**
- Project ref: `vlmcfymcwzgzwwoedeoo`
- API URL: `https://vlmcfymcwzgzwwoedeoo.supabase.co`
- Region: `eu-west-1` · PostgreSQL 17.12 · Free tier
- Render account connection: **Barkalmo ecosystem**
- Render workspace: **Moses's workspace** (`tea-dc3ffjmtlv9c73c70t40`)

The Render workspace currently has zero services and zero Render Postgres instances. No deployment or paid resource has been created.

## Database connection — least privilege

The applied Supabase migrations create a dedicated database role named `barkalmo_backend` with `NOLOGIN`, `NOSUPERUSER`, `NOINHERIT` and `NOBYPASSRLS`. It has only the grants and RLS policies needed for the private `access_private` and `audit_private` schemas. It cannot read Auth email/profile data; account existence is checked through a restricted boolean function.

Before connecting, set a strong unique password and enable login for this role in Supabase SQL Editor:

```sql
ALTER ROLE barkalmo_backend WITH LOGIN PASSWORD '<your-unique-strong-password>';
```

Keep that password in a password manager. Do not use the `postgres` superuser connection URI for the application.

Copy the **Session pooler** URI from Supabase Project → Connect, using username `barkalmo_backend.vlmcfymcwzgzwwoedeoo` and the actual pooler host supplied by Supabase. Use port 5432 and database `postgres`. Do not guess the host. Store the completed URI only in Render's private environment settings as `BARKALMO_DATABASE_URL`. Optional trusted CA PEM contents use `BARKALMO_DATABASE_SSL_CA`.

The Node.js pool is capped at three connections, has finite connection/query timeouts and enforces TLS certificate verification.

## Environment variables

Backend service (private runtime settings):

- `BARKALMO_DATABASE_URL` — private session-pooler URI for `barkalmo_backend`.
- `BARKALMO_DATABASE_SSL_CA` — optional trusted CA PEM.
- `SUPABASE_URL` — `https://vlmcfymcwzgzwwoedeoo.supabase.co`.
- `SUPABASE_PUBLISHABLE_KEY` — publishable key used by the server to call Supabase Auth `/auth/v1/user`; never put a secret/service-role key here.
- `BARKALMO_BOOTSTRAP_ADMIN_SUBJECT` — optional first administrator's Supabase Auth UUID. Only set after the Auth user exists. Bootstrap is transactionally locked and idempotent; remove the setting after success.
- `BARKALMO_PRODUCER_SECRET__<PRODUCER_ID_NORMALIZED>__V<KEY_VERSION>` — one high-entropy HMAC secret per registered product producer and key version.
- `PORT` — supplied by Render.
- `BARKALMO_PLATFORM_ADAPTER_MODULE` — optional trusted override; default is the built-in `src/platform/adapters.js`.

Static-site build variables (public, build-time only):

- `VITE_SUPABASE_URL` — same project URL.
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable key. This key is designed for browser use; never use a secret/service-role key in Vite variables.

## Built-in runtime

- API start command: `npm start` (Node.js 22+).
- API health checks: `GET /health/live` and `GET /health/ready`.
- Static-site build: `npm install --no-audit --no-fund && npm run build`; publish directory: `dist`.
- Browser sign-in: `login.html`, Supabase JS, PKCE and `sessionStorage`; no self-registration. Configure Supabase Auth email sign-in and allow the exact deployed redirect URL, for example `https://barkalmo.co.ke/login.html`.
- The backend verifies access tokens with Supabase Auth, resolves capabilities and department scope from the private access schema, enforces route permissions and uses PostgreSQL-backed rate limiting.
- Role management, workspace bootstrap and audit/security APIs are wired to the built-in adapter. The operational dashboard reports unavailable/degraded source sections until HR, Careers, finance and operations adapters are connected. Other product dispatchers remain pending.

## Audit event producers

Product producers authenticate to `POST /v1/audit/events` using HMAC headers:

- `X-Barkalmo-Producer`
- `X-Barkalmo-Timestamp` — Unix seconds, accepted within ±5 minutes
- `X-Barkalmo-Signature` — `v1=<64 hex chars>`

HMAC-SHA256 input is the timestamp, a period, then the exact raw body bytes. The producer must be active in `audit_private.producer_registry`; secrets are injected from the host secret manager. Idempotency keys protect retries. The browser cannot register producers or read producer secrets.

## Deployment is intentionally deferred

Before creating a Render service:

1. Enable login/password for `barkalmo_backend` and privately configure the Supabase session-pooler URI.
2. Configure Supabase Auth email sign-in and the exact redirect allowlist.
3. Create the first Supabase Auth user. If this is the first root administrator, set its UUID in `BARKALMO_BOOTSTRAP_ADMIN_SUBJECT` privately.
4. Verify Render's GitHub integration can clone the private `barkalmo123/barkalmo-ecosystem` repository.
5. Review free-tier limits and environment variables before any service is created.
6. Deploy only after the user explicitly asks; do not add billing or paid resources.

The current Render workspace is empty. No deployment has been started, and no database credentials, publishable keys or bootstrap account IDs have been committed to the repository.
