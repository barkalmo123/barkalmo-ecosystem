# Community Hub embedding audit and safe integration plan

Audit date: 2026-12-04  
Target branch: `architecture/self-contained-ecosystem-modules` (PR #59)  
Scope: read-only source inspection. No production configuration, database, secrets, or runtime was changed.

## Finding

Community Hub browser source is now routed through first-party Ecosystem paths, but the backend is **not embedded**. The current `products/community/source/server.js` is a standalone CommonJS application, not an importable router or application factory. It must not be imported by the root API in its current form.

## Verified technical blockers

1. **Module format mismatch.** The root repository declares `"type": "module"`; Community's server starts with CommonJS `require(...)`. A direct static import is not a safe integration strategy.
2. **Dependencies are not installed at the root.** The Community manifest declares Express 4, Socket.IO 4, bcryptjs, jsonwebtoken, nodemailer, helmet, express-rate-limit, dotenv and S3 SDK dependencies. The root manifest currently has `pg`, Supabase and S3 SDK packages, but does not declare Express, Socket.IO, bcryptjs, jsonwebtoken, nodemailer, helmet, express-rate-limit or dotenv. A module-local package manifest does not make those packages resolvable from the root API process.
3. **Import-time environment requirements and resources.** The standalone server loads dotenv, requires `JWT_SECRET` and `DATABASE_URL`, creates its own PostgreSQL pool with `search_path=community,public`, creates an HTTP server and Socket.IO instance, and owns its own application middleware/routes. This conflicts with the root API's existing shared pool and HTTP server.
4. **Schema ownership is not reconciled.** Its `init()` routine creates and alters numerous tables in the `community` schema (including users, groups, memberships, messages, settings, login/audit events and file metadata). Do not call this routine against the shared Ecosystem database until the exact existing schema, constraints, indexes, data and RLS/security posture have been recovered and compared. No migration is authorized by this audit.
5. **Separate local identity remains active.** The server has local password hashes, local JWT sessions and local roles. Its newer central SSO flow maps a central account ID to `users.barkalmo_account_id`, but still authenticates against a Community-local user row and signs a Community-local JWT. Existing account IDs, group membership, grants and admin permissions need a deliberate identity mapping; never auto-link by email alone and never silently replace the local authorization model.
6. **Central SSO endpoint still has a legacy default.** The Community SSO exchange uses `BARKALMO_SSO_API_URL` with a fallback to the old API Render hostname. The embedded version must use a configured same-origin/Ecosystem-owned server-side SSO adapter and must not retain a legacy host fallback.
7. **Socket.IO lifecycle is separate.** The standalone app constructs Socket.IO against its own HTTP server. The Ecosystem API already creates its own native HTTP server and owns its upgrade handler. Community real-time events must be registered on that existing server at the dedicated `/digital/community/socket.io` path, with explicit ownership and shutdown; a second listener is not acceptable.
8. **Browser prefix and server route contract must agree.** The browser now calls `/digital/community/api/*` and uses `/digital/community/socket.io`. The standalone Express routes are currently registered at `/api/*`. The embedded router must strip/handle the module prefix exactly once, preserve query strings and request bodies, and avoid intercepting unrelated Ecosystem routes.
9. **Provider/storage concerns need adapter injection.** Community currently reads its own environment configuration for mail, AI, S3-compatible storage, Supabase Storage and Bouncer scanning. The embedded implementation must use approved Ecosystem-owned adapters and existing service environment values, with no secrets in browser code and recoverable provider-failure responses.
10. **Static hosting is separate from API hosting.** Community public files already live in this repository, but the root build/static output must serve the portal and its assets under `/digital/community/`; the old proxy must not be removed until this and all API/socket workflows have been proven.

## Safe implementation sequence

### A. Freeze the current bridge
- Keep the existing Community proxy mapping while the old upstream remains the only proven backend.
- Do not remove the mapping merely because browser URLs now use the Ecosystem origin.
- Confirm the required upstream configuration is present before changing browser traffic or deploying; this audit cannot inspect or disclose Render secrets.

### B. Recover and map the data model
- Inventory every Community table, column, constraint, index, sequence, foreign key, trigger, function, and existing row count in the source database using read-only queries.
- Compare that inventory with the existing Ecosystem Supabase/PostgreSQL project and its `community` schema.
- Identify the canonical central account identifier and map existing Community user IDs, group memberships, grants, admin permissions and ownership references without changing IDs prematurely.
- Review RLS and server-role access. Do not enable a new route until authorization tests prove members cannot cross group or account boundaries.
- Produce a reviewed, reversible migration plan and backup/restore check before any schema or data write.

### C. Extract side-effect-free backend components
- Refactor the Community implementation into an injectable service/repository layer and an Express router factory, with no listener, pool, dotenv load, required secrets, schema initialization, timer, or network connection at import time.
- Inject the existing Ecosystem database access and central identity/authorization services.
- Replace Community-local password and JWT ownership with the central session/identity contract while preserving the module's group-level roles and grants as module-scoped authorization.
- Move email, AI, file storage and malware scanning behind existing Ecosystem adapters.
- Add a Socket.IO registration function that attaches to the root API HTTP server and returns a cleanup function; it must not create or listen on another server.

### D. Mount and verify before cutover
- Mount HTTP routes under `/digital/community/api` and Socket.IO under `/digital/community/socket.io`.
- Test central login, account linking with explicit proof of control, registration policy, password recovery, groups, grants, group chat, direct messages, file upload/download, calls/signalling, notifications, AI, admin actions and audit history.
- Test mobile browser navigation, PWA scope, deep links, offline/reconnect states, prefix rewriting, polling and WebSocket upgrade.
- Run root tests/build and end-to-end preview smoke tests. Verify that no request reaches a legacy Community hostname or separate module service.
- Only after all gates pass should the proxy mapping and legacy environment variables be retired through a reviewed change.

## Current status

- Browser first-party URL/theme/PWA cleanup: present on PR #59.
- Community API and Socket.IO proxy path contract tests: present on PR #59.
- Embedded Community backend: not implemented.
- Central identity conversion and existing-account migration: not implemented.
- Community database schema/data migration: not performed.
- Render or Supabase production changes: none.
- CI and deployed end-to-end smoke tests: not established by this audit.

This document records blockers and acceptance gates; it does not claim Community Hub is live or self-contained.


## Live shared-database schema verification — 2026-12-04

A read-only inspection of the configured Ecosystem Supabase project confirmed that the Community schema already exists. It is not an empty schema to be bootstrapped.

- The existing `community.users` table has an integer primary key and a nullable UUID column named `supabase_user_id`. It does **not** have `barkalmo_account_id`.
- The database has a partial unique index, `users_supabase_user_id_unique`, on non-null `community.users.supabase_user_id`. This is the supported existing one-to-one link to a Supabase Auth user UUID.
- Read-only aggregate counts at inspection time: 5 Community user rows; 0 linked `supabase_user_id` values; 5 unlinked rows. No duplicate non-null Supabase user IDs were found.
- Existing Community operational tables include `chat_groups`, `members`, `group_grants`, `messages`, `dm_messages`, `ai_private_messages`, `files`, `announcements`, `settings`, `login_events`, `audit_logs` and `pw_resets`. The table inventory also returned their current column definitions and primary keys.
- The `community` schema is explicitly present and the inspected tables report RLS enabled. RLS being enabled does not by itself prove that the root API's database role has the intended privileges or that all policies are correct; those must be checked before mounting routes.
- `identity_private.external_identities` contains active `supabase-auth` provider records. The central session resolver must supply the actual Supabase Auth user UUID as its subject for the `supabase_user_id` mapping. A text Ecosystem account ID is not interchangeable with that UUID.

### Corrective implementation note

The earlier PR #59 identity repository targeted the nonexistent `barkalmo_account_id` column. That assumption is now superseded: the repository has been updated to use the existing `community.users.supabase_user_id` UUID field, qualify the Community schema explicitly, and validate the central subject as a UUID. The authorization repository has also been changed to qualify its Community table references instead of relying on a session-level `search_path`.

The mapping repository update is source-only. No Community users were linked, no records or schemas were modified, and no migration was applied. Account linking still requires explicit proof of control over both accounts; do not backfill these five records by email or by guessed UUID.

The root API integration remains blocked until its central-session resolver is proven to return the Supabase Auth UUID, its database role's access to the `community` schema is verified, and the module's full workflow tests pass.


### Central session resolver verification — 2026-12-04

The root API already has a trusted `createSupabaseAuthVerifier` in `src/platform/supabase-auth.js`. It verifies the access token against Supabase Auth over HTTPS, checks JWT subject/session claims, and calls `identity_private.is_auth_session_active`. Its returned contract is `subject` (the Supabase Auth UUID), `sessionId`, and `verifiedIdentity.emailVerified`; it does not return the older Community adapter's expected `authenticated` and top-level `emailVerified` fields.

Added `src/community/central-session-resolver.js` as a strict adapter for that real contract. It accepts only a Bearer token, invokes the root verifier, requires the Supabase Auth provider and verified email, then verifies the active Ecosystem account and matching active `identity_private.external_identities` row before returning the central session object. It does not trust decoded JWT claims on their own and does not match accounts by email.

A read-only aggregate query confirmed 3 currently active central accounts satisfy the resolver's account/provider/email-verification join. This is an eligibility count only; it does not link any Community profiles or imply that those accounts own any of the five existing Community users.

Added `test/community-central-session-resolver.test.js` for bearer validation, verified identity, UUID checks, active account/provider joins and denial cases. The resolver is not yet injected into the Community adapter or mounted in the root API. The next gates remain: run the tests/CI, verify the actual Render database role's privileges and RLS behavior on `community` tables, then mount routes through the existing API server only after backend lifecycle extraction.


### Community schema access and RLS review — 2026-12-04

A further read-only inspection confirmed that the authorization repository's referenced columns exist:

- `community.users`: `id`, `username`, `role`, `perms`, `supabase_user_id` (alongside legacy profile/authentication fields).
- `community.chat_groups`: `id`, `is_public`.
- `community.members`: `group_id`, `user_id`.
- `community.group_grants`: `group_id`, `user_id`.

The database metadata reports RLS enabled on the inspected Community tables, but `pg_policies` returned no policies for `users`, `chat_groups`, `members` or `group_grants`. The role-grant inspection returned table privileges for `postgres` only among the checked roles (`postgres`, `service_role`, `authenticated`, `anon`). This is not proof that the Render API connection uses `postgres`; its configured connection role has not been verified.

**Security consequence:** do not mount the Community routes yet. First establish the actual database role used by `BARKALMO_DATABASE_URL`, its schema/table privileges, and the intended server-side RLS bypass or policy strategy. The Community authorization layer must enforce membership and grants in trusted server code, and tests must prove private group data is not exposed. Do not create broad grants or permissive policies to make integration work.


### Identity account-key correction — 2026-12-04

A deeper column-level inspection found that `identity_private.accounts.id` is **text**, not UUID. The original resolver draft incorrectly assumed it could cast the account ID to UUID and equate it with the Supabase Auth user ID. That assumption is not part of the schema contract.

Corrected `src/community/central-session-resolver.js` to resolve the account through the explicit `identity_private.external_identities` row instead: match `provider='supabase-auth'`, `provider_subject` to the verified Supabase Auth UUID, `active=true`, and `account_id` to the text account primary key. It separately verifies the Auth user record and active account status. No account-ID cast and no email-based matching are used. Added a regression assertion for this distinction.

The read-only eligibility count was repeated using the explicit provider-subject mapping and still returned 3 active, confirmed-email central accounts. This is not evidence that any Community profile belongs to those accounts; the five existing Community profiles remain unlinked.

The root API pool factory reads `BARKALMO_DATABASE_URL`, enforces PostgreSQL TLS certificate verification, and uses a small shared pool. Render service metadata confirms the existing API remains on the target repository's `main` branch. Render's service metadata does not expose the connection role, and the database SQL inspection tool runs with its own privileged SQL-editor context. Therefore the deployed API role remains unverified; do not infer it from SQL-editor grants or service metadata.


### Render runtime baseline — 2026-12-04

Read-only Render metadata confirms the existing three services remain attached to `barkalmo123/barkalmo-ecosystem`, branch `main`, with no new module service created:

- API `barkalmo-ecosystem-api`: `srv-dc3j8756e07s73ckaag0`.
- Code Studio execution worker `barkalmo-runtime-worker`: `srv-dc57b6gu01pc73fmvfbg`.
- Static preview `barkalmo-ecosystem-preview`: `srv-dc3i2o29lscs73b0cokg`.

The latest live deploy records inspected for all three services point to main commit `39534dc085af27ad114d778ca0184545f8544966`. PR #59's branch is not deployed by these services. No Render service settings, environment variables, deployments or runtime services were changed in this inspection.
