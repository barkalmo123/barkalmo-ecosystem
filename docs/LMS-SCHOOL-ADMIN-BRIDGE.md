# LMS School administration bridge

The LMS School product has its own Supabase database and login/session model. The ecosystem Superadmin and delegated administrators manage school registrations and entitlements through the central admin directory using a signed-secret service bridge. The bridge does not expose the LMS service-role key to the ecosystem API.

## Required deployment configuration

On the LMS School web service:

- SUPABASE_URL — the dedicated LMS Supabase project URL.
- SUPABASE_SERVICE_KEY — server-only key for the LMS project; never expose it to the browser.
- JWT_SECRET — random secret of at least 32 characters for LMS sessions.
- APP_URL — public HTTPS origin of the LMS School service.
- BARKALMO_LMS_ADMIN_BRIDGE_SECRET — a randomly generated shared secret of at least 32 characters.
- PAYSTACK_SECRET — optional until school subscription checkout is enabled; use the correct KES-enabled Paystack account.

On the central Barkalmo Ecosystem API service:

- BARKALMO_LMS_ADMIN_URL — the public HTTPS base URL of the LMS School service, without a trailing slash.
- BARKALMO_LMS_ADMIN_BRIDGE_SECRET — exactly the same secret configured on the LMS service.

Generate the shared secret in a password manager or secure secret generator. Do not paste it into source code, GitHub, chat, or browser variables. Rotate it on both services together if it is exposed.

## Database migration

Apply products/lms-school/source/migrations/001_multi_tenant_school_management.sql to the dedicated LMS Supabase project, not the central ecosystem database. The migration creates the institution directory, memberships, entitlements, plans, academic structures, students, staff, attendance, assessments, results, fee structures, invoices and subscription records. The API uses server-side tenant checks and school_id filters; browser clients must not use the service-role key.

## Administration flow

1. A school submits its institution registration and nominated management email. The central ecosystem admin reviews the registration and records the signed management agreement before activation.
2. The school administrator creates an LMS account using the School Administrator role and the same management email.
3. An ecosystem administrator reviews the institution and management agreement, then activates it.
4. The school administrator claims the school ID and can subscribe to a configured plan or wait for a complimentary entitlement.
5. Paid entitlements are created only after Paystack verification or a signed Paystack webhook. Complimentary entitlements require the same management agreement reference recorded at activation.
6. School staff are added by an owner or school administrator using an existing approved LMS account. Role defaults or explicit capabilities determine what each member can read, create, update and delete.

## Current limitations

- The bridge code and pages are committed but not connected until both Render services have the two bridge environment variables and the LMS service is deployed.
- Apply the migration before opening the new registration and workspace pages.
- Configure at least one active school plan in the ecosystem Superadmin page before paid subscriptions can start.
- Paystack credentials are not included in this repository. No payment is collected until the correct secret is configured and a plan is active.
- The legacy LMS portal data and routes have not yet been migrated into the new tenant tables. Do not mix old single-school records with new tenant workspaces.
- End-to-end verification is required for account registration, school approval, plan checkout, webhook, gift access, staff permission assignment and tenant isolation before production use.
