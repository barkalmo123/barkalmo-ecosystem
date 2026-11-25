# Phase 18 — Usage Ledger and Reconciliation

## Purpose and boundary

The usage ledger records product consumption, reservation release/expiry and corrective usage adjustments. It is not the merchant financial ledger and does not record currency, payment provider transactions, refunds, settlements or payouts.

## Event model

The append-only event schema is in `contracts/usage-ledger-event.schema.json`. A committed usage event references its reservation and completed outcome. A correction is a new event referencing the original committed event; historical rows are never edited or deleted.

Adjustment direction is explicit:
- `consume`: add billable/consumed units.
- `restore`: restore units after a documented failure or approved correction.

Every adjustment records a reason and actor. The repository must enforce account ownership, event-reference validity, idempotency and cumulative adjustment bounds so a source event cannot be restored repeatedly beyond its original units.

## Repository requirements

- `appendIdempotently(event)`: append-only insert keyed by account-scoped idempotency key; same payload returns original event, different payload conflicts.
- `getEvent({ accountId, eventId })`: account-scoped source lookup.
- `listForAccount({ accountId, productId, feature, limit, cursor })`: newest-first, cursor-paginated, account-scoped history.
- Never update/delete ledger events through ordinary application APIs.
- Enforce uniqueness and adjustment bounds atomically under concurrency.
- Keep event metadata small and non-sensitive; never store prompts, file contents, credentials or payment secrets.

## Reconciliation lifecycle

A scheduled worker must identify expired reservations and compare reservation state with ledger events:
1. Expired, uncommitted reservations become released/expired once.
2. Committed reservations must have exactly one matching usage event.
3. Released reservations must not have a committed usage event.
4. A missing or duplicate event becomes a reconciliation exception, not a silent rewrite.
5. Approved corrections append adjustment events and preserve original history.

Worker execution must be idempotent, bounded, observable and safe to retry. The worker does not make payment refunds.

## Current implementation status

- Ecosystem-side ledger service, event schema, tests and preview are authored.
- The service depends on an injected persistent append-only repository; no database engine is assumed.
- Tests are authored but not executed against real storage.
- No worker, scheduler, durable storage, billing invoice calculation or customer charge has been connected.
