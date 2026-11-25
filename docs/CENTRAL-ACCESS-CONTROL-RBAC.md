# Central access control and role administration — Phase 71

## Database foundation
Migration `supabase/migrations/20261125161636_access_control_foundation.sql` is applied to Supabase project `vlmcfymcwzgzwwoedeoo`. It creates private `access_private` tables for the capability catalogue, roles, role capabilities, account-role assignments and rate-limit buckets. It seeds 44 capabilities and one system-managed `super-admin` role. No user has been assigned that role yet.

The migration creates a dedicated `barkalmo_backend` database role with `NOLOGIN`, `NOSUPERUSER`, and `NOBYPASSRLS`. It has only the schema/table grants required by the backend, explicit RLS allow policies for that role, and no direct table access for `anon` or `authenticated`. It can check whether an Auth account exists only through the restricted boolean function `access_private.account_exists(uuid)`; it cannot read user emails or other Auth profile fields.

Before a runtime can connect, set a strong password and enable login for `barkalmo_backend` in Supabase. Do not use the `postgres` superuser connection string for the application. The pooler username should be `barkalmo_backend.<project-ref>` in session mode.

## Authentication and authorization
- `src/platform/supabase-auth.js` verifies access tokens by requesting Supabase Auth `/auth/v1/user` over HTTPS. Only the verified subject UUID is returned to application code.
- `src/platform/postgres-access-repository.js` resolves capabilities and department scopes from active role assignments, enforces gateway route capabilities, and applies PostgreSQL-backed rate limits.
- `src/admin/role-permissions-service.js` creates and updates roles, assigns and revokes access, checks department boundaries, verifies target accounts, blocks self-assignment/self-revocation, prevents privilege escalation and protects the last root administrator.
- `src/admin/role-permissions-dispatch.js` implements the UI's `/v1/admin/access/roles` and `/v1/admin/access/assignments` API contracts.
- `src/platform/adapters.js` composes the built-in Supabase Auth and PostgreSQL access adapters into the central gateway. Administrator workspace navigation is also connected to the role store. The operational dashboard returns explicit unavailable/degraded sections until HR, Careers, finance and operations source adapters are connected. Other product dispatchers remain unavailable until connected.

## First administrator bootstrap
The migration creates the system-managed `super-admin` role but deliberately assigns it to nobody. To bootstrap the first administrator, create that person as a Supabase Auth user, then privately set `BARKALMO_BOOTSTRAP_ADMIN_SUBJECT` to that user's exact Auth UUID in the backend environment. Startup performs a transactionally locked, one-time assignment and writes an access event to the central audit chain. The operation is idempotent for the same account and refuses to bootstrap if any active role assignment already exists. Remove the environment variable after successful bootstrap.

The UI does not accept a caller-supplied actor ID. All actor identity is derived from the verified bearer token. Reasons are hashed before persistence; raw reason text is not written to the audit trail.

## Still outstanding
- The backend database role is currently `NOLOGIN`; its password has not been configured.
- No Render service exists, so the database URL, Supabase Auth publishable key and bootstrap subject have not been added to Render.
- The first administrator has not been bootstrapped.
- Product APIs beyond role administration are not yet connected to the built-in adapter.
- Run the focused CI suite on the latest commit and complete full-suite stabilization before deployment.
- Render deployment remains deferred. No billing or deployment action has been taken.

## Database-enforced safeguards
Migrations `20261125162322_access_control_database_guards.sql` and `20261125162329_fix_system_role_guard_return.sql` add database triggers that require every department assignment to match the role's department, prevent global roles from being assigned to a department, and block edits to the system-managed super-admin role or its capability set. The guard functions have fixed search paths and execute privileges are restricted to the backend role. The latest Supabase security advisor no longer flags private access/audit tables; the only remaining warning is the unrelated pre-existing `public.rls_auto_enable()` function.

## Browser sign-in
`login.html` and `src/auth/supabase-browser.js` now provide password and existing-account magic-link sign-in using the pinned Supabase JS SDK. Browser sessions are kept in `sessionStorage` (not `localStorage`), refreshed by the SDK, and exposed to existing admin pages through `window.barkalmoAuth.getAccessToken()`. Admin dashboard, account, audit and role pages initialize this bridge before making API calls. Self-registration is disabled in the magic-link flow; account creation remains invitation-controlled.

Configure Supabase Auth's email provider and allow the exact redirect URL for the deployed sign-in page (for example `https://barkalmo.co.ke/login.html`, plus the local development URL if used). Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as build-time public variables; never use a secret/service-role key in Vite. The server independently verifies each bearer token against Supabase Auth and derives permissions from the private role store.

Migration `20261125162736_access_control_account_and_root_guards.sql` adds database-level validation that every new role assignment belongs to an existing Supabase Auth account, and a transaction-serialized trigger that prevents revoking the final active root administrator even if an application path bypasses the service-layer check.

## Administrator dashboard behavior
The workspace bootstrap endpoint now derives its navigation from verified role capabilities. The operational dashboard endpoint is connected to the same access resolver and department scope, but its product source registry is intentionally empty for now. It reports product sections as unavailable rather than inventing employee, vacancy, finance, order or payment counts.

The live administrator navigation is intentionally restricted to the connected overview, role management and audit/security pages. Account administration and other product dashboards remain visible as clearly labelled previews/quick links where appropriate, but are not presented as connected modules until their server adapters are implemented.
