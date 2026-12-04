# LMS School schema recovery and integration boundary

Date: 2026-12-04
Branch: architecture/self-contained-ecosystem-modules

## What source recovery confirmed

The copied LMS source contains four SQL migration files:

- `001_multi_tenant_school_management.sql`: school tenant foundation, school memberships, academic years, terms, classes, subjects, fee structures, students, staff, attendance, assessments, results, invoices, payment records, payment methods, entitlement mirror, audit events, and an entitlement sync function.
- `002_barkalmo_central_account_sso.sql` and `003_barkalmo_central_account_sso.sql`: central Barkalmo account-to-LMS-user mapping with previous-role and central-provisioning metadata. These overlap and should be reconciled before any migration is adopted.
- `002_tenant_specific_school_payment_processing.sql`: provider/payment metadata and payment confirmation function.
- `004_school_preview_access.sql`: expiring read-only preview sessions and credentials.

These files are a useful tenant/payment/SSO foundation. They are **not a complete schema dump for the existing LMS application** and must not be treated as a ready-to-run migration into the shared Ecosystem Supabase project.

## Portal API contract observed in the copied frontend

The portal client is a legacy API consumer. It sends bearer-token requests to the same-origin module prefix and expects a legacy token and state payload.

| Capability | Frontend API operations observed |
|---|---|
| Sign-in / onboarding | `POST /api/login`, `POST /api/register`, `POST /api/change-password`, `POST /api/set-password` |
| Session and school selection | `GET /api/state`, `GET /api/schools/memberships`, `POST /api/sso/link-confirm` |
| Account administration | `GET /api/pending`, `POST /api/approve/:id`, `POST /api/reject/:id`, `POST /api/role/:id`, `POST /api/config` |
| Academic records | Generic `/api/t/:table` operations for marks, remarks, homework, submissions, comments, lessons, meetings, calendar events, timetable, requirements, levies and salaries |
| Attendance / timetable | `POST /api/attendance`, `POST /api/timetable/generate`, `POST /api/timetable/remedial`, `POST /api/teacher/:id` |
| Files / profile | `POST /api/upload`, `GET /api/file-url`, `POST /api/logo`, `POST /api/me/avatar` |
| Fees / payments | `POST /api/pay/init` currently returns HTTP 410 in the legacy backend and instructs users to use school-configured payment methods |

The frontend state contract is broad: it expects a user identity plus collections for users/pending users, marks, homework and submissions, parent comments, payments, levies, salaries, meetings, calendar, timetable, remarks, lessons, requirements and attendance. A replacement must preserve role-appropriate filtering and tenant scope rather than returning a global unfiltered state object.

## Legacy backend behavior and risks

The copied backend currently owns its own Express app, Supabase service-role client, JWT signing and verification, login/register endpoints, role rules, audit logging, upload handling and standalone listener. Its generic table endpoint performs role checks against legacy LMS roles and uses table-specific conflict keys. These behaviors cannot simply be mounted inside the root API because they rely on a different identity, schema and trust boundary.

The legacy login also blocks accounts already linked to a central Barkalmo identity and directs them to central sign-in. Its SSO exchange endpoint validates the server-to-server central identity and then issues a separate LMS JWT. This is a transition bridge, not the desired final shared-session architecture.

## Current Ecosystem integration gap

- The root API has LMS billing/entitlement and admin-related dispatchers, but the copied portal's full operational school API is not yet represented by a complete root dispatcher.
- The root server routes `/digital/lms-school/*` through the configured legacy upstream proxy before static module serving. When the upstream is absent, the proxy deliberately fails closed.
- The LMS public portal is packaged into the root build, but packaging it does not make its legacy API available.
- The portal client currently sends its legacy token as a bearer token. It has not yet been converted to rely exclusively on the central Ecosystem session and selected school tenant.

## Missing schema and identity mappings

1. The recovered migration set does not create all legacy tables queried by the portal/server, including `users`, `settings`, `activity_log`, homework/submission, timetable, marks, forum and examination/proctoring tables.
2. The tenant foundation introduces UUID-based `school_memberships.user_id`, while the legacy application has its own LMS user identity and the central identity service uses Barkalmo account IDs. A verified mapping and migration plan is required before joins or authorization can be rewritten.
3. The two central-account SSO migrations overlap; consolidate their intended columns and constraints into one reviewed migration before adopting them.
4. The tenant payment migration's functions and encrypted provider credentials need a shared-database role/RLS review. Do not copy service-role assumptions from the old dedicated Supabase project.
5. Existing root LMS dispatchers do not yet prove parity for the portal's school operations.

## Required replacement API contract

The new adapter should be a side-effect-free router factory injected with the root server's shared database pool, central authentication/principal resolver, tenant authorization service, storage service and audit service. It must not create a second Express listener, database pool, local JWT secret or independent Supabase service-role client.

Every operation must resolve, in order:

1. The authenticated central Ecosystem principal.
2. The active school tenant selected by the user or validated from a signed tenant context.
3. A current membership and role/permission within that school.
4. The resource's tenant ownership before read, write, file access or mutation.

The API should expose explicit resource routes for school membership, student/staff, academic year/term/class/subject, attendance, timetable, lessons, homework/submissions, assessments/results, fees/invoices/payment methods, files, and school administration. Avoid recreating the legacy generic `/t/:table` endpoint; it hides resource-specific validation and authorization behind table names.

## Safe next implementation sequence

1. COMPLETE: inspect the actual legacy LMS database using read-only catalog queries. The live table/column/key/index inventory and policy/function review are now recorded below.
2. Build a field-by-field mapping from every portal API operation and payload to an Ecosystem route, tenant scope, permission and repository.
3. Reconcile central account, LMS user and school membership identity mappings with collision reports.
4. Extract a side-effect-free LMS router using the existing root HTTP server, shared pool and central identity.
5. Add route-level contract tests and cross-tenant isolation tests before any schema migration or runtime switch.
6. Keep the current fail-closed LMS upstream route until the replacement passes the complete login, registration, tenant selection, academic, finance, assessment and file acceptance suite.

## CI findings and latest verifier correction

- The earlier malformed-regex issue was corrected, but the next CI run exposed a second verifier defect: the static HTML scan treated a runtime template expression such as `${user.avatar}` as a literal file path.
- The verifier now excludes runtime template expressions while continuing to enforce directory containment and existence checks for static local assets. The correction is in commit `c9b1956ac4b0568c335ae6b94ea72a672eff0c46`.
- Added `test/lms-school-assets-verifier.test.js` to verify both behaviors: runtime expressions are ignored, while missing static assets still fail. Test commit: `31ed98daaac9f5142576979bc07daa5845440a4a`.
- On commit `329ec9a7475cd62270a25ee5c89014f3e86ac967`, the platform test process reported 1,269 passed and 0 failed, but the workflow job remained failed because dependency installation invoked the postinstall build and hit the asset-verifier false positive. Ecosystem verify/build and shared-upload security jobs failed at the same install/build boundary.
- On corrected head `3cbb69193de5385865bca9c6de1f0237e7d94b74`, Ecosystem verification/build, platform tests, unified gateway tests, shared upload security checks, and Community Hub Windows/Linux installers passed. Code Studio Windows/Linux installer jobs were still in progress at last check.

## Safety boundary

No migration was applied, no LMS records were moved, no upstream was removed, and no Render service was changed as part of this recovery.

## Authentication cutover finding (confirmed from the live portal source)

The portal's current `public/api.js` keeps a module-local bearer token (`TOK`) and sends `Authorization: Bearer <TOK>` on every API request. The login handler posts username/password to `POST /api/login`, stores the returned token in session storage, and calls the legacy `/api/state` endpoint. This is a separate LMS JWT session, not the central Ecosystem session.

The current central SSO path is also a bridge: `POST /api/sso/login` exchanges a PKCE authorization code with the Ecosystem API server-to-server, resolves or creates a row in the legacy LMS `barkalmo_account_links` table, then returns a separately signed LMS JWT. The portal subsequently uses that LMS JWT. Existing LMS account linking is therefore not yet equivalent to central-session authentication.

**Do not solve this by simply changing `LMS_API_ROOT` or forwarding the central access token into the legacy backend.** The root API needs a central-principal-aware LMS adapter. Until that exists, keep the current proxy fail-closed and preserve the existing SSO bridge only where it is intentionally required for the legacy runtime.

### Authentication cutover acceptance tests

- A central session resolves to exactly one Ecosystem principal; invalid, expired or revoked sessions are rejected.
- School tenant context is selected from a verified membership, never trusted solely from a browser-supplied school ID.
- Every read, write, upload, download, admin action and background job is checked against both tenant ownership and role/permission.
- Existing LMS-to-Barkalmo account links are reconciled without creating duplicate identities or changing school membership ownership.
- Legacy LMS JWTs cannot be used to access central API routes after the agreed cutover.
- Central sign-out/revocation and school membership removal take effect on subsequent requests.
- Superadmin access is sourced from central authorization, not a mutable LMS-local role field.
- A school user cannot access another school's records by changing IDs, query parameters, route parameters or file keys.



## Follow-up source and live-project inspection (2026-12-04)

A fresh read-only inspection confirmed that the copied repository does contain the four migration files listed above. The LMS operational migration set is therefore partially recoverable from the repository; the user does not need to export those four files manually.

The connected Ecosystem Supabase project was also inspected read-only. It currently contains the `billing_private.lms_school_*` subscription/entitlement tables, but it does **not** contain the operational `schools`, `school_memberships`, `school_students`, `school_classes`, `school_attendance`, `school_assessments`, `school_results`, `school_invoices`, `school_payment_records`, or `school_payment_methods` tables. The live project also has no Money Market-specific schema. The separate HR project remains separate and was not queried or changed.

The four copied LMS migrations are not safe to apply as-is to the shared Ecosystem database:
- They target the legacy `public` schema and include a legacy Supabase `service_role` trust model.
- The SSO migration 002 and 003 overlap and need a single canonical definition.
- The first migration intentionally omits the existing portal's legacy `users`, `settings`, activity log and multiple academic/assessment tables.
- The payment confirmation function uses `SECURITY DEFINER`; it requires a dedicated privilege and search-path review before any adoption.

Accordingly, the next implementation artifact must be a reviewed `lms_private` schema design and a tenant-safe migration, not a blind replay of the legacy public-schema SQL. The existing legacy LMS database itself is not among the connected Supabase projects, so historical rows and its complete catalog constraints cannot be extracted through the current account connection.

No production schema, row, RLS policy, or function was changed during this inspection.


## Verified legacy LMS Supabase catalog (read-only, 2026-12-04)

The legacy LMS project was found through the connected primary Supabase account and inspected read-only (ACTIVE_HEALTHY, Postgres 17). The live database contains 52 public tables spanning:

- Core identities/configuration: `users`, `settings`, `activity_log`.
- School academics: levies, payments, marks, homework, submissions, comments, remarks, lessons, meetings, salaries, calendar events, timetable, requirements and attendance.
- Forum and assessment: forum posts, game permits, exams, exam questions, exam attempts and proctor snippets.
- Legacy Careers records: profiles, jobs, applications, history, votes, notifications, certificates, subscribers, messages and updates.
- Multi-tenant LMS: schools, memberships, academic years, terms, classes, subjects, fee structures, students, staff, attendance, assessments, results, invoices, payment records, payment methods, entitlement mirror, audit events, central account links and preview sessions/credentials.

The actual live column definitions, primary keys, foreign keys and indexes were retrieved. Notable unique constraints include school-scoped student admission numbers, school-scoped class names/streams, school-scoped invoice numbers, school-scoped memberships, unique assessment/student results, unique payment references, unique timetable slots, unique exam attempts per exam/registration number, and one-to-one central-account/LMS-user links.

The legacy LMS project currently has no school user, school, membership, academic or payment records; the observed non-zero data is six activity-log rows and one career profile. Do not assume these rows are disposable; preserve and account for them in any migration plan.

The live public schema has RLS enabled on all inspected tables but only two policies were found: public SELECT on published `career_jobs` and public SELECT on published `career_updates`. All other tables have no RLS policies. The legacy backend uses its own Supabase service-role client, so this is not a safe policy model to carry into the shared Ecosystem database.

The live project has no user-defined triggers in the public schema. It contains the expected school functions `confirm_school_payment` and `sync_lms_account_entitlement`, plus the RLS auto-enable event-trigger function. Both school functions are `SECURITY DEFINER` with a fixed `public` search path; they require a fresh privilege and schema review before any target implementation. The two overlapping central SSO migrations remain redundant even though the live table has the merged columns.

This removes the earlier need for a user-supplied LMS schema export: the legacy operational catalog is now accessible through the connected account. The migration target must still be redesigned for the Ecosystem's private schemas and central identity; do not replay legacy `public` migrations directly.
