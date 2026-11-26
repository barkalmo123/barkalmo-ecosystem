# Barkalmo DB v0.3 API

Base URL: `https://db.barkalmo.co.ke` · JSON in/out · errors: `{ "error": "...", "code": "..." }`.
Codes → HTTP: `INVALID` 400 · `UNAUTHENTICATED` 401 · `FORBIDDEN`/`QUOTA_EXCEEDED` 403 · `NOT_FOUND` 404 · `UNIQUE_VIOLATION`/`CONFLICT` 409 · `RATE_LIMITED` 429 (with `Retry-After`) · `READ_ONLY` 503 · `DISK_FULL` 507.

## Data API — header `x-api-key: bdb_live_…` (key scopes: `read`, `write`)
| Method & path | Scope | Notes |
|---|---|---|
| `GET /v1/collections` | read | |
| `POST /v1/:collection` | write | body = document; optional `_id` |
| `GET/PUT/DELETE /v1/:collection/:id` | read/write/write | PUT creates or replaces |
| `GET /v1/:collection?where=<json>&limit=&offset=` | read | `limit` ≤ 500 (default 100) |
| `POST /v1/transactions` | write | `{operations:[{op:"put"\|"delete",collection,id,document}]}`, 1–100, atomic |
| `GET/POST /v1/:collection/indexes` | read/write | `{field, unique}` |
| `POST /v1/query` | read (writes need `write`) | `{sql}` |
Reserved collection names on these routes: `collections`, `transactions`, `query` (use SQL for such collections).
Every response carries `X-RateLimit-Limit/Remaining/Reset`.

**where**: `{"city":"Bungoma","age":{"$gte":18,"$lt":65},"tag":{"$in":["a","b"]}}`. Operators: `$gt $gte $lt $lte` (same-type number/string only), `$ne $in $nin $exists`. `_id` may be filtered. Equality, `$in` and range conditions use an index when one exists on the field.

## SQL-like language
```
SELECT * | COUNT(*) | f1, f2 FROM coll [WHERE expr] [ORDER BY f [DESC]] [LIMIT n [OFFSET m]]   -- default 100 rows, max 1000
INSERT INTO coll VALUES {"_id":"x","a":1}      INSERT INTO coll (a,b) VALUES (1,'x'),(2,'y')    -- ≤100 rows
UPDATE coll SET a = 1, b = 'x' WHERE expr      DELETE FROM coll WHERE expr                      -- WHERE required, ≤100 docs
CREATE [UNIQUE] INDEX ON coll (field)          SHOW COLLECTIONS      SHOW INDEXES ON coll
EXPLAIN SELECT ...                              -- shows primary-key / index-eq / index-in / index-range / full-scan
```
`expr`: `AND OR NOT ( )`, `= != <> < <= > >=`, `IN (...)`, `NOT IN`, `BETWEEN a AND b`, `LIKE 'pat%'` (case-sensitive, `%` `_`), `IS [NOT] NULL`. Strings use `'…'` (`''` escapes). Top-level fields only. `OR` queries scan.

## Customer account API — header `Authorization: Bearer <token>`
`POST /auth/register {email,password(12+),orgName}` (no token: the email must be confirmed first when confirmation is required) · `POST /auth/login` → `{token}` (403 `EMAIL_NOT_VERIFIED` until confirmed)
`POST /auth/confirm {token}` · `POST /auth/resend-confirmation {email}` · `POST /auth/forgot {email}` · `POST /auth/reset {token,newPassword}` · `GET /auth/providers`
`GET /auth/google/start[?org=Name]` / `GET /auth/github/start[?org=Name]` (browser redirects; callback `/auth/<provider>/callback`) · `POST /auth/exchange {code}` → `{token}` (one-time code from the provider redirect)
See `docs/AUTH.md`. · `GET /account/me` · `POST /account/password`
`GET/POST /account/members`, `DELETE /account/members/:id` (owner/admin) · `GET/POST /account/projects` · `GET /account/projects/:id` · `GET …/usage?days=`
`GET/POST /account/projects/:id/keys` (`{name,scopes,expiresInDays}`; the raw key is returned **once**) · `POST /account/keys/:id/revoke {graceMinutes}` · `POST /account/keys/:id/rotate {graceMinutes}`
`POST /account/projects/:id/query {sql}` (single statement) · `POST /account/projects/:id/script {sql, continueOnError}` (multi-statement; writes need developer role or higher) · `GET /account/projects/:id/sql/history` · `GET|POST /account/projects/:id/sql/saved`, `DELETE …/sql/saved/:id` · `GET /account/projects/:id/health`
AI assistant: see docs/AI.md. Connect a provider to the signed-in account: `POST /account/providers/:provider/link` → `{url}` (google | github | barkalmo). Barkalmo sign-in: `GET /auth/barkalmo/start`. `GET /account/me` also returns `member` (perk) and `providers`.
Roles: `owner > admin > developer > viewer` (viewer is read-only). Organizations start `pending` unless `REGISTRATION_MODE=open`; pending organizations cannot create projects/keys.

## Administration API — admin token from `POST /admin/login`
`GET /admin/overview` · `GET /admin/orgs?limit=&offset=` (returns `total`) · `POST /admin/orgs/:id/status {status: active|pending|suspended}` · `PUT /admin/orgs/:id/limits {limits}` · `GET /admin/orgs/:id/members`
`POST /admin/users/:id/reset-password {newPassword}` · `POST /admin/users/:id/verify-email` · `GET/POST /admin/projects` (v0.2-compatible; creates in the legacy org unless `orgId`) · `POST /admin/projects/:id/disable|enable`
`GET /admin/projects/:id/keys|usage` · `POST /admin/keys/:projectId/rotate` (issues an extra key) · `POST /admin/keys/:keyId/revoke` · `POST /admin/projects/:id/query {sql, allowWrite}`
`GET /admin/storage` · `GET /admin/storage/snapshots/:id/download` (verified `.tar` backup) · `GET /admin/diagnostics` (deployment checks) · `POST /admin/storage/snapshot` · `POST /admin/storage/compact {dryRun=true, prune=false, retainSnapshots}` · `POST /admin/storage/verify` · `POST /admin/storage/pitr {lsn|timestamp, name}`
`GET /admin/audit?limit=` · `GET /admin/metrics` · `GET /metrics` (Prometheus; admin token or `METRICS_TOKEN`) · `GET /health` (public).

Limit keys: `maxProjects, maxKeysPerProject, maxDocuments, maxStorageBytes, maxRequestsPerDay, requestsPerMinute`.
