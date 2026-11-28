# LMS School administration bridge

The LMS School product has its own Supabase database and login/session model. The ecosystem Superadmin and delegated administrators manage school registrations and entitlements through the central admin directory using a signed-secret service bridge. The bridge does not expose the LMS service-role key to the ecosystem API.

## Required deployment configuration

On the LMS School web service:

- SUPABASE_URL — the dedicated LMS Supabase project URL.
- SUPABASE_SERVICE_KEY — server-only key for the LMS project; never expose it to the browser.
- JWT_SECRET — random secret of at least 32 characters for LMS sessions.
- APP_URL — public HTTPS origin of the LMS School service.
- BARKALMO_LMS_ADMIN_BRIDGE_SECRET — a randomly generated shared secret of at least 32 characters.
- SCHOOL_PAYMENT_ENCRYPTION_KEY — a base64-encoded or 64-character hex 32-byte key used to encrypt school-owned provider credentials. Generate and store it securely; do not commit it.
- PAYSTACK_SECRET — legacy single-school fee collection only. It is not used for Barkalmo LMS subscriptions and must not be treated as a shared credential for multiple schools. New tenant fee collection uses each school's own payment configuration.

On the central Barkalmo Ecosystem API service:

- BARKALMO_LMS_ADMIN_URL — the public HTTPS base URL of the LMS School service, without a trailing slash.
- BARKALMO_LMS_ADMIN_BRIDGE_SECRET — exactly the same secret configured on the LMS service.

Generate the shared secret in a password manager or secure secret generator. Do not paste it into source code, GitHub, chat, or browser variables. Rotate it on both services together if it is exposed.

## Database migration

Apply products/lms-school/source/migrations/001_multi_tenant_school_management.sql to the dedicated LMS Supabase project, not the central ecosystem database. The migration creates the institution directory, ecosystem-account links and entitlement snapshots, memberships, academic structures, students, staff, attendance, assessments, results, fee structures, invoices, payment records and school-owned payment method configuration. The API uses server-side tenant checks and school_id filters; browser clients must not use the service-role key.

## Administration flow

1. A school submits its institution registration and nominated management email. The central ecosystem admin reviews the registration and records the signed management agreement before activation.
2. The school administrator creates an LMS account using the School Administrator role and the same management email.
3. An ecosystem administrator reviews the institution and management agreement, then activates it.
4. The ecosystem Superadmin links the school to an active Barkalmo ecosystem account. That account owns the LMS product subscription; plans, billing and entitlements are configured centrally in the ecosystem. The LMS service consumes a authenticated ecosystem-bridge entitlement snapshot and does not create a separate school subscription.
5. The ecosystem Superadmin configures plans and assigns the entitlement to the linked ecosystem account. The central billing outbox synchronizes the account's entitlement to LMS over the authenticated administration bridge; failed deliveries can be retried from the Superadmin page. School fee collection is independent and configured by each school's own administrator.
6. School staff are added by an owner or school administrator using an existing approved LMS account. Role defaults or explicit capabilities determine what each member can read, create, update and delete.

## Current limitations

- The central Superadmin page and bridge code are committed. The standalone LMS source is prepared on branch `ecosystem-account-billing-school-payments`; it is not merged or deployed yet. The central API needs `BARKALMO_LMS_ADMIN_URL` and `BARKALMO_LMS_ADMIN_BRIDGE_SECRET`; the LMS service needs the matching `BARKALMO_LMS_ADMIN_BRIDGE_SECRET`.
- Apply the migration before opening the new registration and workspace pages.
- The central ecosystem now has LMS subscription plan and account-subscription tables, Superadmin plan configuration, gift/manual account assignment, audit records and an entitlement outbox that synchronizes account status to LMS. The central migration is applied to the Barkalmo ecosystem database. Paid customer checkout, provider payment verification, automated renewals and subscription revenue reconciliation are still not enabled.
- School payment methods are tenant-scoped; provider credentials are encrypted at rest and public settings are allowlisted. Provider-specific collection adapters and signed fee-payment webhooks must be connected before automated M-Pesa/online collections are enabled. The existing legacy Paystack fee route is not yet migrated to the new tenant payment settings.
- The legacy LMS portal data and routes have not yet been migrated into the new tenant tables. Do not mix old single-school records with new tenant workspaces.
- End-to-end verification is still required for account registration, school approval, account linking, account entitlement synchronization, school payment configuration, staff permission assignment and tenant isolation before production use. Do not merge the standalone LMS branch or enable production school onboarding until its dedicated database migration and Render secrets are configured.
