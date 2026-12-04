# Community Hub embedding and identity recovery

Date: 2026-12-04
Branch: architecture/self-contained-ecosystem-modules

## Read-only live database findings

The connected Ecosystem Supabase project was queried using read-only catalog and aggregate queries:

- 13 tables exist in the `community` schema.
- `community.users` contains 5 local profiles.
- 0 of those profiles have a `supabase_user_id` mapping.
- There are 0 RLS policies in the `community` schema.
- RLS is enabled on the Community tables, but enabled-without-policies is not an operational authorization strategy.
- The current Render database connection role was not established by the SQL Editor query. The SQL Editor executes with a privileged role and cannot prove what the deployed API's PostgreSQL role can or cannot bypass.

No user rows were exported or modified.

## Legacy backend hazards confirmed from source

`products/community/source/server.js` is still a standalone application entry point. It:

- Loads dotenv and reads an independent `JWT_SECRET` and `DATABASE_URL`.
- Creates its own PostgreSQL pool and sets `search_path=community,public`.
- Runs startup DDL and creates/alter tables and indexes at application startup.
- Maintains local password hashes, local tokens, local role/perms and superadmin promotion from environment variables.
- Creates a separate Express application and Socket.IO server.
- Initializes separate storage, email and scanner integrations.

It must not be imported into the Ecosystem API as-is. Doing so would create competing auth, pool, schema mutation and process lifecycle behavior.

## Required safe embedding design

1. Extract a side-effect-free `createCommunityApplication({ pool, authenticate, authorize, storage, scanner, mailer, ai, audit })` factory.
2. Remove all startup DDL, dotenv loading, independent pool creation, local JWT signing and environment-based user promotion from the embedded runtime.
3. Mount the Community router into the existing Ecosystem API and attach Socket.IO to the existing HTTP server.
4. Resolve every HTTP and socket identity through the central Ecosystem principal resolver.
5. Add an explicit one-to-one identity reconciliation workflow. A local profile must only be linked after the account owner proves control of both the central account and the existing Community account, or after a documented admin-verified recovery process. Email equality alone is insufficient.
6. Preserve the existing five local profile IDs and group/message ownership; never bulk-create replacement profiles or silently reassign records.
7. Define least-privilege policies and grants for the deployed runtime role. The policy predicates must enforce owner, group membership, group grants and administrative capability as appropriate. Do not grant broad authenticated access to private messages, reset records, audit logs or group grants.
8. Test both direct HTTP and Socket.IO access, including revoked central sessions, removed memberships, group invite/grant boundaries, private DMs, file access and cross-account ID substitution.

## Current blocker and safe decision

The profile mappings are currently absent and the live Community schema has no RLS policies. No identity links or policies were written because the deployed API role, existing account ownership evidence and exact access matrix must be verified before enabling access. Keep the legacy route as a migration bridge until the central-auth runtime and cross-tenant tests pass.

No production DDL, policy, account link, data update, secret change, Render service change or deployment was performed during this recovery.
