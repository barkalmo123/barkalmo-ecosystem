# Money Market schema and financial workflow recovery

Date: 2026-12-04
Branch: architecture/self-contained-ecosystem-modules

## Recovery result

The complete Money Market application source is present in `products/money-market/source`, but there is no checked-in SQL schema or migration directory alongside it. The shared Ecosystem Supabase project has no dedicated Money Market schema. A separate legacy Money Market Supabase project was subsequently found through the primary Supabase connection and its live catalog and function definitions were inspected read-only; see the verified catalog section below.

The legacy source code alone was insufficient to reconstruct the database. The original database is now accessible, and its tables, columns, keys, indexes, RLS state and withdrawal function have been verified directly. Historical data migration still requires reconciliation and backup planning.

## Tables and database functions referenced by the server

The legacy server directly accesses these tables:

- `users`: identity, credentials, profile, referral, role/status, lockout, and client number fields.
- `settings`: JSON-like configuration values including brand, rates, fund index, withdrawal limits, and public content.
- `investments`: plan, principal, Paystack reference, fund-index-at-purchase, withdrawn/used amounts, paid date, and referral reward attribution.
- `withdrawals`: user/investment, amount, status, decision metadata, payout reference, and payout metadata.
- `reset_codes`: user, email/SMS code hashes, expiry, and failed-attempt count.
- `messages`: public contact submissions.
- `audit_log`: actor, event, and timestamped audit history.
- `assist_grants`: user, requester, consent status, request/decision/expiry timestamps.

The application also calls the Postgres RPC `request_withdrawal(p_user, p_inv, p_amt)`. Its implementation is not present in this repository. The function is security- and money-critical: it must validate investment ownership, activation delay, withdrawal cap/limit, available value, pending requests, and atomic reservation of the requested amount.

Foreign-key relationships are implied by the PostgREST relationship hints:
- `withdrawals.user_id -> users.id`
- `investments.user_id -> users.id`

The server also expects a unique Paystack reference constraint on `investments.paystack_ref` to make webhook replay insertion harmless, but the actual constraint must be verified from the original database catalog before migration.

## API and role contract recovered

- Public: configuration, contact form, health checks.
- Member: registration, login, password reset, profile, summary, checkout, withdrawal request, and support-consent workflow.
- Admin: user approval/rejection, unlock, withdrawal decisions, messages, logo, operational lists and CSV exports.
- Finance: payment/withdrawal reporting and marking an approved withdrawal paid with a payout reference.
- Superadmin: fund valuation, rates/limits/content/brand settings, role assignment, audit history, read-only portal inspection, and consent-gated assisted withdrawal.

Legacy roles include `user`, `admin`, `finance`, and `superadmin`. These must become central Ecosystem capabilities; a browser-supplied or legacy JWT role must never authorize a financial action after cutover.

## Critical financial correctness findings

1. The Paystack webhook currently responds before its asynchronous persistence work completes. It must be replaced by a verified, idempotent event processor that persists the provider event and investment in one transaction or durable outbox workflow.
2. The current webhook validates plan and amount but the source does not establish the complete database-side uniqueness and replay protections.
3. Withdrawal approval and investment balance updates are separate PostgREST operations. They are not atomic and can leave a withdrawal approved while the investment balance is not updated (or vice versa).
4. Finance payout marking is a separate status update and must be idempotent, auditable, and reconciled against the approved withdrawal.
5. The `request_withdrawal` RPC source is missing. Do not replace it with a client-side calculation or infer its SQL from the display helper.
6. Assisted support actions require an accepted, unexpired customer consent grant. This must be enforced by the database transaction as well as the API route.
7. Existing settings include fund index, rates, withdrawal limits and plan pricing. Preserve their audit trail and effective dates; do not silently seed assumed values.

## Target Ecosystem design

Create a dedicated non-public `money_market_private` schema and a separate financial ledger. Do not reuse Commerce order or merchant ledger tables. The reviewed design must include:

- Central account mapping and role/capability authorization.
- Investor profiles and investment contracts.
- Immutable provider events with signature verification, idempotency keys and payload hashes.
- Double-entry journal headers and balanced journal lines.
- Investment units / fund-index snapshots and valuation history.
- Withdrawal requests, reservation/approval/rejection and payout settlement state transitions.
- Consent grants for assisted support, with strict expiry and revocation.
- Password-reset/verification handled by central identity rather than local credentials.
- Append-only audit events and reconciliation exceptions.
- RLS enabled on every table, with backend-only access in the private schema and no service-role key in browser code.

All financial mutations should be performed by narrowly scoped, transaction-safe database functions or server-side transaction handlers. A retry must never duplicate an investment, withdrawal reservation, payout, or ledger posting.

## Required verification before migration or cutover

1. Recover a schema-only export from the original Money Market Supabase project, including constraints, indexes, triggers, functions, grants, and RLS policies.
2. Verify the original Paystack event handling and unique reference constraint.
3. Recover and test the exact `request_withdrawal` function, including all limits and race-condition handling.
4. Produce a row-count and referential-integrity report for users, investments, withdrawals, reset codes, audit, and assisted-access grants.
5. Map each legacy user to one central Ecosystem account without matching on email alone where ambiguity exists.
6. Reconcile opening balances and investment units before any ledger cutover.
7. Test duplicate webhooks, concurrent withdrawals, payout retries, rejection/reversal, consent expiry/revocation, and cross-account access.
8. Keep the legacy proxy and read-only fallback until all reconciliation totals and acceptance tests pass.

## Current safe boundary

No Money Market production data was read or changed. No schema was created or applied. No user balances, payment settings, provider secrets, or financial records were modified. The target schema and migration remain a design task until the original database constraints and withdrawal function can be verified.


## Verified legacy Supabase catalog (read-only, 2026-12-04)

The legacy Money Market project was found through the connected primary Supabase account and inspected without reading user PII or changing data. It is ACTIVE_HEALTHY (Postgres 17). The database contains exactly these eight public tables:

- `users` — 3 rows
- `investments` — 0 rows
- `withdrawals` — 0 rows
- `reset_codes` — 0 rows
- `messages` — 0 rows
- `audit_log` — 2 rows
- `settings` — 5 rows
- `assist_grants` — 0 rows

The exact table columns, primary keys and foreign keys were recovered from the live catalog. The legacy indexes include unique `investments.paystack_ref`, unique `users.email`, `users.username`, `users.client_no`, and `users.ref_code`, plus the withdrawal and investment lookup indexes. There are no user-defined triggers in the inspected public schema.

All eight tables have RLS enabled, but the live project has **zero RLS policies**. The legacy server uses a Supabase service-role client, which bypasses RLS. The target backend must not inherit this broad service-role model.

The exact live function signature is `public.request_withdrawal(p_user uuid, p_inv uuid, p_amt numeric)`. Its implementation locks the matching paid investment row, enforces a three-day activation delay and KES 100 minimum, reads the current fund index and plan withdrawal limit, calculates the Nairobi-day cap and available value, subtracts pending withdrawals, updates the investment's daily reservation fields, and inserts a pending withdrawal in the same database function transaction. This source has now been recovered and must be preserved as the baseline behavior while strengthening auditability and testing.

The database has no policies and no trigger-based guardrails. The function is not declared `SECURITY DEFINER`; preserve least privilege and add explicit execute grants only to the trusted API role in the target design.

This removes the earlier need for a user-supplied schema export: the legacy catalog and withdrawal function are now accessible through the connected account. A schema-only export artifact is still not checked into this repository; the catalog findings above are verified directly from the source database.

## First-party ledger domain foundation — 2026-12-04

Added `src/money-market/ledger-service.js` and `test/money-market-ledger-service.test.js`.

The domain boundary now:
- validates positive safe-integer minor-unit amounts and a single ISO-style currency code;
- rejects unbalanced journals before a transaction begins;
- requires an idempotency key and stable source reference;
- fingerprints the financial event and rejects reuse of a key for different content;
- delegates journal header and line insertion to one transaction-capable repository contract;
- treats a repeat of the same financial event as a replay, not a second posting.

This is intentionally a domain foundation, not a live ledger cutover. There is no Money Market database repository wired into production yet, and the shared database does not yet have the reviewed `money_market_private` schema. The legacy service still runs independently. Do not enable investment capture, webhook posting, withdrawals or payouts through this module until the schema, repository, authorization, provider verification, ledger reconciliation and concurrency tests are complete.

The latest full platform test suite and ecosystem verification workflow both passed on commit `19fafeb8b0d0f8898e5fd298f9c99ac6d5f65336`, including the new Money Market unit tests.
