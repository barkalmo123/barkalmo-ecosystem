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

## Legacy application contract found in the frontend

The existing portal's API client uses the following legacy endpoints:

- Authentication and state: `POST /api/login`, `POST /api/register`, `GET /api/state`.
- School tenant discovery: `GET /api/schools/memberships`.
- Existing LMS identity link: `POST /api/sso/link-confirm`.
- Domain APIs include attendance, timetable, homework, submissions, marks, lessons, meetings, calendar, files, fees, invoices, and school payment-method/payment workflows.

The portal still expects a legacy LMS session token and a legacy state response containing user, pending-user, attendance, homework, timetable, lesson, fee and related collections. The current root Ecosystem SSO exchange only returns a verified central account identity; it does not issue a compatible LMS session or provide the operational school state API.

## Important migration gaps

1. The recovered migration set does not create all legacy tables queried by the portal/server, including the existing LMS `users`, `settings`, `activity_log`, homework/submission, timetable, marks, forum and examination/proctoring tables.
2. The tenant foundation introduces UUID-based `school_memberships.user_id`, while the legacy application has its own LMS user identity and the central identity service uses Barkalmo account IDs. A verified mapping and migration plan is required before joins or authorization can be rewritten.
3. The two central-account SSO migrations overlap; consolidate their intended columns and constraints into one reviewed migration before adopting them.
4. The tenant payment migration's functions and encrypted provider credentials need a shared-database role/RLS review. Do not copy service-role assumptions from the old dedicated Supabase project.
5. The root API's existing LMS dispatchers currently cover platform admin/billing operations, not the full school operational API.

## Safe next implementation sequence

1. Capture the actual legacy database schema and constraints from the currently configured LMS database using read-only catalog queries or a verified schema-only export.
2. Map every portal API operation and payload to an Ecosystem route, tenant scope, permission and repository.
3. Design a side-effect-free LMS router using the existing root HTTP server, shared pool and central identity. Do not create a second listener, pool, auth system or Supabase project.
4. Reconcile user/account mappings and tenant ownership with explicit collision reports. Preserve school memberships, student/staff records, files, assessments, payments and audit history.
5. Add route-level contract tests and tenant-isolation tests before any schema migration or runtime switch.
6. Keep the current fail-closed LMS upstream route until the replacement passes the complete login, registration, tenant selection, academic, finance, assessment and file acceptance suite.

## CI findings and latest verifier correction

- The earlier malformed-regex issue was corrected, but the next CI run exposed a second verifier defect: the static HTML scan treated a runtime template expression such as `${user.avatar}` as a literal file path.
- The verifier now excludes runtime template expressions while continuing to enforce directory containment and existence checks for static local assets. The correction is in commit `c9b1956ac4b0568c335ae6b94ea72a672eff0c46`.
- Added `test/lms-school-assets-verifier.test.js` to verify both behaviors: runtime expressions are ignored, while missing static assets still fail. Test commit: `31ed98daaac9f5142576979bc07daa5845440a4a`.
- On commit `329ec9a7475cd62270a25ee5c89014f3e86ac967`, the platform test process reported 1,269 passed and 0 failed, but the workflow job remained failed because dependency installation invoked the postinstall build and hit the asset-verifier false positive. Ecosystem verify/build and shared-upload security jobs failed at the same install/build boundary. Code Studio Windows/Linux installer jobs also stopped at ecosystem dependency installation; the Community Hub installer workflow was still in progress at the last check.
- The verifier correction and focused regression test have been committed after those failed runs. No workflow run for the corrected head has yet been observed, so build and installer status remain pending verification.

## Safety boundary

No migration was applied, no LMS records were moved, no upstream was removed, and no Render service was changed as part of this recovery.
