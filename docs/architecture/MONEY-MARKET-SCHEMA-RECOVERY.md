# Money Market schema and financial workflow recovery

Date: 2026-12-04
Branch: architecture/self-contained-ecosystem-modules

## Recovery result

The complete Money Market application source is present in `products/money-market/source`, but there is no checked-in SQL schema or migration directory alongside it. The currently connected Ecosystem Supabase project has no dedicated Money Market schema. The only connected Supabase projects are the Ecosystem project and the separate HR project; no legacy Money Market Supabase project is available through the current connection.

This means the application contract can be recovered from source, but the original database constraints, triggers, indexes, row-level security policies, and historical data cannot be truthfully reconstructed from the JavaScript alone.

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
