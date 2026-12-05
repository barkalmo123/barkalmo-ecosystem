# LMS legacy test-data import boundary

Date: 2026-12-06

## Decision

The old LMS rows were identified by the owner as test data. The central school label for this archive is **Barkalmo**. This is a test-data classification, not a declaration that Barkalmo is a real operating school tenant.

## Safety rules

- The legacy Supabase project remains separate and unchanged; it is read-only during this work.
- No legacy password hashes, local passwords, or raw legacy credentials are copied.
- Legacy user IDs are mapped only through an explicit central-account link. Email matching alone does not grant school membership or roles.
- The old `superadmin` role is not automatically converted into a tenant owner; `board` and `teacher` users with no central account remain pending links/invitations.
- Historical payment rows from the test project are not imported as real paid invoices or re-settled. No live payment credentials or methods are enabled.
- The old generic attendance table contains student and staff attendance; the central schema now has separate student and staff attendance destinations.
- The old lessons table is preserved using flexible labels until class, stream, subject and teacher references can be normalized.
- Legacy activity is archived separately from current trusted audit events.

## Added central schema support

The additive migration creates private, RLS-protected tables for staff attendance, lessons, verified legacy-user links, import batches, per-record idempotency keys, and legacy activity archive. All new tables deny browser-role access and grant server-side access only.

## Read-only dry-run utility

A reusable report builder is in `src/lms-school/legacy-dry-run.js`, with CLI entry point `scripts/lms-legacy-readonly-dry-run.js`.

Run it from a trusted operator environment with a read-only PostgreSQL connection string:

```sh
LEGACY_LMS_DATABASE_URL='postgresql://<read-only-user>:<password>@<host>:5432/<database>?sslmode=require' \
  node scripts/lms-legacy-readonly-dry-run.js
```

The utility:
- begins a PostgreSQL `READ ONLY` transaction and always rolls it back;
- selects explicit non-secret columns and never selects `pw_hash`;
- emits aggregate counts, role/kind breakdowns, and one-way source fingerprints;
- does not emit names, emails, user IDs, payment references, settings values, or activity details;
- never connects to or writes to the central database and cannot create tenant records, memberships, invoices, or payments.

Use a database role with SELECT-only privileges even though the transaction is read-only. The CLI intentionally does not create a connection string or read secrets from the repository.

## Import procedure

1. Run the source read-only inventory and review its sanitized report.
2. Match each legacy user to an active central account using normalized email and verify the person; store only a SHA-256 email fingerprint and central account ID.
3. Stage a dry-run batch labelled `test-data`; compare counts and duplicate source IDs. Do not create memberships for unmatched or unapproved users.
4. If a future archive import is requested, require a separate approval to commit test archive rows. The unique source keys make retries idempotent.
5. Keep the tenant pending and payment methods disabled. Do not activate live collection or create charges from test payment history.

## Current state

The read-only dry-run utility and tests are added in a feature branch; they have not yet passed CI or been merged. The previously applied schema foundation remains empty: no school, memberships, students, staff, attendance, lessons, payments, import batches, or activity records have been created. The CLI has not been run against the legacy database from this environment because no read-only database connection string has been provisioned here.
