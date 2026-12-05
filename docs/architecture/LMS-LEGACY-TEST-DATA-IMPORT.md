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

## Import procedure

1. Run a source read-only inventory and export with only the fields needed for migration. Explicitly omit `pw_hash`.
2. Match each legacy user to an active central account using normalized email and verify the person; store only a SHA-256 email fingerprint and central account ID.
3. Stage a dry-run batch labelled `test-data`; compare counts and duplicate source IDs. Do not create memberships for unmatched or unapproved users.
4. If a future real migration is requested, require a separate approval to commit test archive rows. The unique source keys make retries idempotent.
5. Keep the tenant pending and payment methods disabled. Do not activate live collection or create charges from test payment history.

## Current state

This change adds schema and tests only. It does not create a school, memberships, students, staff, attendance, lessons, payments, import batches, or activity records. No Render deployment is required for this additive database-only foundation.
