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
