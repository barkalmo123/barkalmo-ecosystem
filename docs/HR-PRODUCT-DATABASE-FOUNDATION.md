# HR product database — initial persistence slice

This migration and repository target a **dedicated HR PostgreSQL database**. They must not be applied to the central identity/access database. The application must connect using a separate `BARKALMO_HR_DATABASE_URL`; do not reuse `BARKALMO_DATABASE_URL`.

## Included in migration 009
- Department records with versioned updates and archive lifecycle.
- Employee directory records, account binding, department assignment and employment lifecycle.
- Append-only HR audit events.
- Department-scoped employee queries are filtered in SQL before pagination.
- Lifecycle and department updates use atomic optimistic-version comparisons.

## Deliberately excluded
- Salary, bank account, tax PIN, national ID, payslip and payroll amounts.
- Candidate/application data owned by Careers.
- Credentials and identity-provider session data.
- Payment execution. HR records provider-confirmed payment evidence only in a later payroll slice.

## Apply and activate
1. Provision a separate PostgreSQL HR product database.
2. Apply `database/migrations/009_hr_employee_core.sql` as its database owner.
3. Configure a dedicated least-privilege database login and TLS connection as `BARKALMO_HR_DATABASE_URL`.
4. Only then compose the HR product adapter and mount the HR dispatcher. This commit does not point the running API at a new database or claim that the HR endpoints are live.

The migration is intentionally not included in Supabase central migrations. The central DB remains responsible for identity, access control and platform audit.


## Phase 83B — Employee lifecycle API hardening

- The public HR employee-create API now accepts only an explicit allowlist of non-sensitive employment fields. It rejects arbitrary payload keys, salary/compensation data, direct account identity links and Careers handoff IDs. Verified identity linking remains the responsibility of the dedicated HR onboarding handoff service.
- Employee creation validates employment type against the HR database enum, bounds display name/job title/employee number, validates calendar dates, and always creates the record in `onboarding` status.
- Employment-status changes require a positive `expectedVersion`; employee lifecycle and department-transfer writes now return a conflict when an optimistic update loses a race rather than misreporting a missing employee.
- Added HR domain tests for input allowlisting, identity-link rejection, valid employment types/dates, mandatory version checks, stale-write conflicts and privacy-safe directory output.
- These are source and CI changes only. They do not apply migrations to an HR database or activate HR endpoints. The separate HR database and its TLS credentials remain a release prerequisite.


## Phase 83C — Verified hire input controls

- The HR accepted-hire approval service now accepts only the approved employment fields; arbitrary candidate identity links, salary/compensation data and other caller-supplied fields are rejected.
- Employment type is checked against the HR database's supported values, start dates must be real calendar dates (not merely parseable strings), and names/job titles/employee numbers are length-bounded.
- Reporting managers must be existing active employees before the hire can be approved.
- Added these checks to the platform test suite. The HR onboarding service still verifies the accepted offer directly with Careers and uses its own handoff identifier; it does not trust event-supplied applicant identity fields.


## Phase 84A — Dedicated onboarding persistence

- Added `database/migrations/012_hr_onboarding_persistence.sql` for HR-owned onboarding cases, task state, private document references and equipment custody/return records. The migration is designed for the separate HR PostgreSQL database only.
- Added `src/hr/postgres-onboarding-repository.js` implementing the onboarding repository contract, with version-checked case/task updates, unique handoff references, private document references and equipment custody history.
- Added tests for repository conformance, handoff lookup, optimistic case/task writes, approved patch fields and document/equipment persistence.
- The migration has **not** been applied to any database. The repository is not activated by the API until the separate HR database is provisioned, the migration is applied there, and trusted Careers, identity, private-file and asset adapters are composed.


## Phase 84B — Department-scoped onboarding access

- The onboarding service now requires a trusted department-scope resolver for listing, reading, receiving and changing onboarding records. Department managers cannot operate on cases outside their assigned departments.
- The PostgreSQL onboarding repository applies department IDs in the SQL query before pagination; it does not fetch global records and filter them in memory.
- Equipment return operations also resolve the onboarding case and enforce the same department boundary.
- Added service and repository tests for fail-closed scope handling and SQL-level department filtering.


## Phase 84C — Onboarding gateway contract

- Added the authenticated `createEmployeeOnboardingDispatch` HTTP boundary for accepted-hire receipt, HR approval, task assignment/completion, private document references, equipment custody/return, account-activation invitations and scoped case reads.
- Registered seven non-overlapping, capability-gated HR onboarding route families in the central gateway and added the dedicated `hrEmployeeOnboarding` dispatcher key to the product-adapter allowlist.
- Added gateway tests for route collision validation, verified actor propagation, strict request fields and query validation.
- These routes deliberately remain unavailable until an approved HR product adapter supplies the onboarding service. Registering the routes does not claim that the HR database or external Careers/identity/storage integrations are live.


## Phase 84D — Conditional onboarding adapter composition

- Extended the dedicated HR product adapter to mount `hrEmployeeOnboarding` only when an absolute `BARKALMO_HR_ONBOARDING_INTEGRATIONS_MODULE` is configured.
- That module must export `createHrOnboardingIntegrations({env,platform,pool})` and provide trusted Careers accepted-offer verification, identity verification/activation invitations and private-file verification. An explicit contract validator rejects missing or malformed adapters.
- The onboarding service reuses the dedicated HR database pool and repositories, while authorization and department scope continue to resolve through central trusted access control.
- Added the optional environment variable names to `.env.example`. No integration module path, HR database URL or credentials have been configured in Render; the onboarding dispatcher therefore remains unmounted.


## Phase 85 — Employee exit persistence and gateway

- Added `database/migrations/013_hr_employee_exit_persistence.sql`, to be applied only after HR migrations 009 and 012 on the dedicated HR database. It stores exit decisions, clearance state, final-payroll review status, access-revocation state and replacement requisition status. It does not store salary or execute payment.
- Added a PostgreSQL exit-case repository with strict patch allowlisting, optimistic version checks and due-exit lookup.
- Employee lifecycle persistence now records the exit-case reference atomically with the employment status transition, enabling idempotent recovery after an interrupted revocation saga.
- Added seven distinct, capability-gated exit route prefixes and an authenticated HTTP dispatcher. The dispatcher is mounted only when the trusted HR integration module provides session-revocation capability.
- Added repository, route and HTTP boundary tests. Migration 013 has been applied to the dedicated Barkalmo HR Supabase project. The Render runtime connection and trusted identity-revocation integration remain release gates.


## Phase 86 — Dedicated HR database configuration (2026-11-26)

- Confirmed the separate Supabase project **Barkalmo HR** (`lelhitonszdahndwibai`) is healthy in `eu-west-1`. It is separate from the central Barkalmo Ecosystem identity project.
- Verified the HR core schema and `barkalmo_hr_app` role before applying the onboarding, employee-exit and runtime-grant migrations in order: 012, 013 and 014.
- Verified seven HR tables, RLS enabled on all four new onboarding/exit tables, four HR app policies, and no employee or exit-case records were created by the migrations.
- Created a dedicated non-superuser login role for the Render runtime, inheriting the HR application role. Verified it has employee read, onboarding write and exit write privileges. Its generated password was stored as a Render secret; it is not recorded in repository files.
- The API now supports Supabase shared session-pooler settings as separate host, user and password environment variables. Render already has the runtime username and password.
- **Still required:** the Supabase HR project root CA certificate (`prod-ca-2021.crt`) in Render variable `BARKALMO_HR_DATABASE_SSL_CA`. The existing HR connection URL reaches the TLS handshake, but Node rejects its self-signed chain without the project CA. The adapter remains safely disabled until the CA is installed and the connection probe succeeds. The new dedicated runtime login is staged in Render; the existing full URL currently takes precedence until the connection is switched to the new role.
