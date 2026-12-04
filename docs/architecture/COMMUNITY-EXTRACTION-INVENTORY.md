# Community Hub extraction inventory

**Inspection target:** `architecture/self-contained-ecosystem-modules` (PR #59)  
**Inspection date:** 2026-12-04  
**Scope:** static source inspection only. No runtime imports, production writes, migrations, service changes, or deployment.

## Decision

Community Hub is **not ready to be mounted** in the Ecosystem API. Its current `products/community/source/server.js` is a complete standalone application, not an importable router. Do not import it from the root ESM API, call its startup chain, or remove the current proxy bridge.

The safe target is a side-effect-free Community application factory that receives explicit Ecosystem-owned dependencies and returns an HTTP router plus a Socket.IO attachment function / lifecycle handle. The existing root API remains the only HTTP listener and the only Render API service.

## Verified standalone startup and process-wide side effects

The current server file:

- Calls `require('dotenv').config()` at module evaluation.
- Reads and validates `JWT_SECRET` and `DATABASE_URL` at module evaluation and throws if absent.
- Calls `pg.types.setTypeParser(20, ...)`, changing BIGINT parsing process-wide for every consumer of the shared `pg` package.
- Constructs its own `pg.Pool` from `DATABASE_URL`, with `search_path=community,public` and `rejectUnauthorized:false` for TLS.
- Defines `init()` containing `CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN`, and index creation. This is a runtime schema bootstrap and is not safe to run against the shared production schema during extraction.
- Defines `promote()`, which can create/update local Community superadmin accounts and overwrite local passwords from environment values.
- Defines `ensureAICommunity()`, which inserts/updates the bot and AI group and populates memberships.
- Creates a new Express app, HTTP server, and Socket.IO server at module evaluation.
- Ends with `init().then(promote).then(ensureAICommunity).then(() => server.listen(PORT, ...))`; failure calls `process.exit(1)`.

These actions must move behind explicit functions. Importing a factory must not read secrets, connect to a database, mutate schemas/data, start timers, bind ports, or exit the process.

## HTTP routing and middleware inventory

The current app installs:

1. Custom CORS allowlist middleware for the legacy Community domains and Capacitor/local origins.
2. Helmet with a custom CSP, framing exceptions, and external font/image/media origins.
3. Express JSON parsing (20 KB).
4. Static hosting from `products/community/source/public`.
5. `/healthz` and installer redirect route `/downloads/:platform`.
6. Authentication/admin middleware based on local Community JWTs and local `users` records.
7. Numerous `/api/*` routes for homepage content, authentication/registration/verification, profile, groups, messages, contacts, admin management, settings, password resets, files, and AI.

The current browser contract calls `/digital/community/api/*`; the root API proxy currently forwards this path to the standalone upstream. When embedded, the adapter must normalize the prefix exactly once, mount only the Community API routes under `/digital/community/api`, and keep static assets served by the Ecosystem static build. Do not mount the old Community static middleware over the Ecosystem shell.

The current standalone app's `/healthz` and `/downloads/:platform` routes also need an explicit decision: either first-party Ecosystem handlers or a namespaced Community router route. Installer links must not leak the old Supabase project or old public bucket.

## Identity and authorization replacement

The old server's `auth` middleware verifies a locally signed JWT with `JWT_SECRET`, then loads `community.users` by local integer ID. Socket.IO independently verifies the same local JWT in its handshake. Local sign-up, email verification, password reset, and local password hashing are also implemented in this server.

The Ecosystem already has a central Supabase auth verifier, central access repository, explicit Community identity adapter, central-session resolver, mapping repository, and Community authorization repository/service in PR #59. They are not wired to the Community routes.

Required replacement:

- Every HTTP request and socket handshake must validate a current central Supabase session using the root verifier, including active session and verified email.
- Resolve the explicit mapping from central Supabase Auth UUID to the existing integer Community profile ID. Never auto-link by matching email or username.
- Preserve existing Community role, permission, group membership, and grant semantics using the existing read-only authorization repository/service.
- Do not issue or accept Community-local JWTs.
- Keep local registration/password/verification/reset endpoints disabled in the embedded deployment; central account registration and recovery own those flows.
- Do not enable socket access until it uses the same central session and Community authorization checks as HTTP.
- No Community profile mapping writes have been performed. The five existing Community profiles were previously observed unlinked; mapping requires a reviewed account-ownership process.

## Database and schema safety

The live shared project already has the `community` schema and operational tables. The observed live `community.users` identity column is nullable UUID `supabase_user_id`; it does not have the old `barkalmo_account_id` column expected by some earlier source code. The standalone `init()` contains an `ALTER TABLE users ADD COLUMN barkalmo_account_id TEXT` and a unique index creation. Running it would alter the live schema and introduce a second, incompatible identity column.

The current Ecosystem root pool is the single shared database pool. Community repositories should receive that pool and use schema-qualified SQL (`community.*`) rather than changing the connection's `search_path` or relying on the old standalone connection string.

Prior live inspection found RLS enabled on Community tables but no policies on `users`, `chat_groups`, `members`, or `group_grants`; only the `postgres` role appeared in the checked table grants. The actual Render API connection role and its effective access remain unverified. This is a hard blocker: do not mount routes, add broad grants, create permissive policies, or assume SQL-editor privileges represent the Render runtime role. First verify the actual runtime role and define a narrowly scoped server-side database access plan.

## Socket.IO integration

The old application constructs `new Server(server, ...)`, registers its own `io.use` local-JWT middleware, connection handlers, rooms, presence, group chat, call signalling, and in-memory state:

- `sockets`: user ID to active socket set.
- `calls`: group ID to active call participants.
- Socket events: `join`, `msg`, `call:join`, `call:leave`, and `signal`, plus history, presence, deletion, and call-state emissions.
- Disconnecting presence uses `setTimeout` to refresh room presence.

The root Ecosystem server already owns one HTTP server and an `upgrade` handler that currently delegates unmatched upgrades to the module proxy. The extraction must attach Socket.IO to that existing server at `/digital/community/socket.io`, route the matching upgrade before the legacy proxy fallback, use central session authentication, and cleanly close/detach its Socket.IO instance during root shutdown. There must be no second `http.createServer`, `server.listen`, or independent process.

The in-memory room/call state is process-local. The current single-instance API deployment model may preserve it, but multi-instance scaling would require a Socket.IO adapter and shared call/presence coordination; do not claim horizontal scalability without that work.

## External service adapters to replace

| Current Community dependency | Required Ecosystem integration |
| --- | --- |
| Direct Bouncer scanner import plus `BARKALMO_WEBSITE_ASSET_SCANNER_*` | Inject the existing `createWebsiteAssetRuntime` scanner; fail closed if unavailable |
| Direct Supabase service-role client for homepage media and installer URL generation | Inject Ecosystem-owned storage adapter; remove old project URL/bucket defaults |
| AWS S3 client and R2 env vars for group files, with PostgreSQL BYTEA fallback | Inject shared storage adapter; preserve private object authorization and malware scanning; no local DB BYTEA fallback unless explicitly approved |
| Direct Resend/Brevo/SMTP mail implementation | Inject the Ecosystem mail sender (Resend sender); do not introduce Community-specific provider secrets |
| Direct HTTP call to a separate AI Engine URL with Community app key/context secret | Inject the shared Barkalmo AI client; retain Community-specific authorization/context boundaries without a separate AI integration |
| Standalone `DATABASE_URL`, local pool and `search_path` | Inject the root pool and schema-qualified Community repositories |
| Local JWT/password auth | Inject central session resolver and Community authorization service |

## Dependency and packaging strategy

The Community package currently declares Express 4, Socket.IO 4, bcryptjs, dotenv, jsonwebtoken, nodemailer, helmet, express-rate-limit, pg, AWS SDK packages, and a second version of `@supabase/supabase-js`. The root Ecosystem package is ESM and currently has `pg`, Supabase JS, and AWS SDK packages but not the Community Express/Socket.IO/middleware dependencies.

Do not add the entire legacy dependency set blindly. The embedded API should only add pinned runtime packages actually needed by extracted router/socket factories. Remove packages made obsolete by central auth, shared AI, storage, mail, and database adapters. Update the root lockfile and test both root API and preview builds before any deployment. Keep Electron/Capacitor packaging dependencies separate from the API runtime.

## Safe extraction sequence

1. Verify the deployed Render API database role and its privileges/RLS behavior; this is the current security gate.
2. Capture a read-only schema inventory and approved account-linking roster. No bootstrap SQL.
3. Split the old server into side-effect-free modules: route registration, socket registration, service functions, and explicit configuration validation. Preserve a standalone compatibility entry only if it can be isolated from Ecosystem runtime and does not run against shared production data.
4. Replace local identity/JWT with central session + explicit mapping + Community authorization. Disable local auth/reset endpoints in the embedded mode.
5. Replace direct storage/scanner/mail/AI dependencies with injected Ecosystem adapters.
6. Attach router and Socket.IO to the existing root API server under first-party paths. Add explicit shutdown lifecycle.
7. Add unit, route, socket, authorization, storage, and regression tests. Test root ESM import safety and assert no listen, pool construction, dotenv mutation, schema bootstrap, or process exit occurs on module import.
8. Run the full root test suite, build, API integration tests, and authenticated browser smoke tests against a non-production test dataset.
9. Only after all gates pass, review proxy cutover and rollback. Preserve the existing proxy bridge until the embedded implementation is proven.

## Current status

- Source inventory: inspected.
- Factory extraction: not started.
- Root API mount: not started.
- Socket.IO attachment: not started.
- Runtime database role/RLS verification: blocked / unknown.
- Community user mappings: none written.
- Schema/data changes: none.
- Render service or environment changes: none.
- Proxy bridge: retained.

## First read-only runtime service composition — 2026-12-04

Added `src/community/community-runtime-services.js` and composed it from the existing `createPlatformAdapters({pool, env})` using the already verified root Supabase Auth verifier and the existing Ecosystem PostgreSQL pool.

The composed service exposes only:

- `resolvePrincipal(authorization)`
- `can(principal, permission)`
- `requireGroupAccess(principal, groupId)`
- `requirePermission(principal, permission)`

It performs no query at construction time, creates no new pool, starts no server, registers no routes or socket handlers, and performs no identity writes. It resolves the central Supabase Auth UUID through the existing active account/provider mapping, then requires the explicit `community.users.supabase_user_id` mapping and reads the existing Community role/permission data. Group access uses the schema-qualified read-only authorization repository.

The profile-link proof verifier is deliberately fail-closed (`false`) in this composition. The returned runtime surface does not expose a link operation. There is no automatic linking or email matching. A future explicit link workflow must be separately reviewed and must prove control of both accounts.

The runtime service is available to the internal platform adapter context for future first-party route handlers, but **no Community HTTP routes or Socket.IO handlers have been mounted**. This does not remove the live proxy bridge and does not resolve the deployed database-role/RLS blocker. The composition tests cover lazy query behavior, verified central identity, explicit profile mapping, read-only queries, group access and module permissions.

A duplicate `a.status = 'active'` predicate in the central-session resolver was also removed; query semantics are unchanged.
