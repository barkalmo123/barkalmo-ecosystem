# Render and Supabase backend connection

Verified: Supabase project Barkalmo123 (`vlmcfymcwzgzwwoedeoo`), eu-west-1, PostgreSQL 17.12, healthy. Render account Barkalmo ecosystem, workspace Moses's workspace; currently no services and no Render Postgres instances. No deployment started.

The backend uses Node.js 22+ and `pg`. Configure `BARKALMO_DATABASE_URL` as a private runtime secret copied from Supabase Project → Connect. For a persistent Render backend, use the shared pooler session mode (port 5432); copy the real host and username from Supabase. The pool is limited to three connections, has finite timeouts and requires TLS verification. Optional CA contents use `BARKALMO_DATABASE_SSL_CA`. Never commit or expose the connection URI.

`BARKALMO_PLATFORM_ADAPTER_MODULE` must point to a trusted server-side module exporting `createPlatformAdapters({pool,env})`. Required functions: `authenticate`, `authorize`, `rateLimit`, `resolveAccess`, `resolveDepartmentScope`, `resolveProducerSecret`. Product dispatchers are also injected. Startup fails closed if adapters are absent. No permissive demo implementation is provided; production auth, capabilities, department scopes, distributed rate limiting and product DB adapters remain outstanding.

Audit producers are authenticated by HMAC, not browser JWT. Headers: `X-Barkalmo-Producer`, `X-Barkalmo-Timestamp` (Unix seconds, ±5 minutes), `X-Barkalmo-Signature` (`v1=<64 hex chars>`). HMAC-SHA256 input is timestamp, period, exact raw body bytes. Producer must be active in `audit_private.producer_registry`; secrets come from a protected secret manager. Idempotency keys protect retries.

Health endpoints: `GET /health/live` (process) and `GET /health/ready` (minimal database check). Before deployment, implement trusted adapters, add private secrets after a service exists, register producers, connect product outboxes, and pass unit/integration/security/E2E tests. Product databases remain separate. Render deployment is still deferred.
