# Merchant Payments, Ledger and Settlement Foundation

Status: **contracts, SQL migration proposal and browser operations preview committed; not deployed or applied**.

## Included
- Tenant-scoped payment intents and idempotency keys.
- Provider webhook inbox with provider event deduplication, payload hash, signature-verification state and retry metadata.
- Refund requests, settlement batches, payout requests and reconciliation exceptions.
- Double-entry financial journals with a posting function checking at least two lines, one currency and equal positive debit/credit totals.
- Browser operations preview for payments, event inbox, refunds, ledger, reconciliation, settlements and payout controls.

## Files
- `database/migrations/005_merchant_payments_ledger_settlement.sql`
- `contracts/merchant-payment-event.schema.json`
- `contracts/merchant-financial-journal.schema.json`
- `contracts/merchant-refund-request.schema.json`
- `contracts/merchant-payout-request.schema.json`
- `merchant-finance-operations.html`
- `previews/merchant-finance-operations-preview.html`

## Provider event processing
1. Receive callback at a provider-specific HTTPS endpoint.
2. Verify signature against the unaltered raw request body using provider-specific documented rules; enforce timestamp/replay windows and key rotation.
3. Deduplicate on provider + provider event ID. Persist payload SHA-256, key version and allowlisted metadata, not card/bank credentials, secrets or unnecessary personal data.
4. Resolve the merchant connection from trusted server-side mapping. Never trust tenant IDs or a signatureVerified flag supplied by the callback body.
5. Process idempotently in a transaction: lock the payment intent, validate state transitions, update order payment status, create a balanced journal once.
6. Mark inbox event processed only after commit. Retry transient errors; quarantine invalid signatures and poison events.
7. Reconcile provider reports against verified payments, fees, refunds, chargebacks and posted journal references. Unexplained differences require investigation.

## Journal rules
A journal is drafted, receives lines, then is posted through `commerce.post_financial_journal(tenant_id,journal_id)`. Posting checks at least two lines, one currency and equal positive debit/credit totals. Posted headers and lines are immutable; corrections use compensating journals. Money uses integer minor units only. This is a merchant subledger foundation, not a complete general ledger. Account mappings, tax and revenue recognition require accounting-owner approval.

Illustrative KES 5,000 payment:
- Debit provider clearing KES 5,000.
- Credit merchant payable KES 5,000.

Illustrative KES 125 provider fee:
- Debit merchant payable KES 125.
- Credit fee expense/recovery KES 125.

Actual treatment depends on Barkalmo's legal role, provider contracts, accounting policy and tax rules.

## Refund controls
Require tenant permission; serialize concurrent refund attempts; enforce captured amount less successful prior refunds; use idempotency; separate requested, reviewed, provider-submitted and verified-success states. Only verified provider success posts a compensating journal. Support failures, reversals and disputes.

## Settlement and payout controls
A settlement report is not the same as a merchant payout. Compare provider totals and event-level references with posted journals. Persist exceptions and resolution evidence; never force a match by silently adjusting ledger entries. Payouts require enabled provider capability, server-derived available balance, limits/risk checks, step-up authentication, approval policy, idempotency and verified provider result. Finance viewers cannot initiate payouts. A requested or submitted payout is not paid.

## Proposed API routes
- `POST /v1/merchant/payments/intents`; `GET /v1/merchant/payments/intents/:id`
- `POST /v1/providers/:provider/webhooks` (raw-body signature verification; not a browser-authenticated merchant route)
- `GET /v1/merchant/payments/events`
- `POST /v1/merchant/refunds`; `POST /v1/merchant/refunds/:id/review`
- `GET /v1/merchant/finance/journals`; `GET /v1/merchant/finance/settlements`
- `POST /v1/merchant/finance/reconciliation-runs`; `GET /v1/merchant/finance/reconciliation-exceptions`
- `POST /v1/merchant/payouts`; `POST /v1/merchant/payouts/:id/approve`
- `GET /v1/merchant/finance/statements`

Merchant APIs require verified identity, active membership, object-level tenant authorization, permissions, audit, correlation IDs and idempotency. Provider callbacks use separate provider authentication, request size limits and strict replay controls.

## Migration review
Migration 005 is proposal-only and depends on 003 and 004. Test all three sequentially on disposable PostgreSQL before staging. Review triggers, SECURITY DEFINER ownership and search_path with actual roles. Restrict journal posting to trusted API service; never expose a generic posting RPC to browser clients. Add provider-specific signature tests, replay tests, reconciliation fixtures and concurrency tests. Confirm accounting, privacy, retention, safeguarding and licensing requirements for each target country. No payment provider is selected or connected and no funds or payouts are created.
