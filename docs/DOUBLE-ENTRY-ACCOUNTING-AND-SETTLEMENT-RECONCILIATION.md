# Phase 46 — Double-entry Accounting and Settlement Reconciliation

## Delivered foundation
- Immutable journal posting orchestration for Barkalmo company-owned activity.
- Each journal must contain at least two lines, use one currency, and balance debit totals to credit totals.
- Every referenced account must be active, postable and configured for the journal currency.
- Journal reversals are represented as new opposite journals; original posted journals are not edited.
- Settlement reconciliation compares provider settlement evidence with imported company bank-statement lines.
- Matching requires exact amount and currency, compatible provider reference, both records unmatched, and an atomic version-checked repository operation.
- Exceptions can be queried separately for finance review.

## Accounting boundaries and principles
- Company books use `barkalmo_company`; merchant funds and merchant liabilities are outside this ledger.
- Integer minor units are used; a journal cannot net different currencies. Foreign exchange requires a separate approved design with explicit rates, gain/loss accounts and evidence.
- Posted journals are immutable. Corrections use reversing journals and new postings.
- The service does not import bank statements itself, call payment providers, initiate transfers or declare a payment successful based on a webhook.
- Chart-of-accounts structure, account classes, opening balances, accrual policy, tax treatment and reporting standards must be approved by a qualified accountant for the actual legal entity.

## Persistence adapter requirements
Implement database transactions for journal header plus all lines, unique idempotency keys, a unique reversal-of constraint (one reversal per original journal), immutable posted rows, foreign keys to active accounts, account-currency validation, optimistic versioning for reconciliation and durable audit append. The reconciliation repository must atomically claim both unmatched records so concurrent workers cannot match either record twice.

## Remaining production work
No database migration, chart-of-accounts seed, bank statement importer, provider settlement connector, transaction adapter, journal query UI, financial statement generator, period-close workflow, automated tests execution or deployment is included. The route declarations are not mounted. A successful match is an accounting evidence link, not a bank transfer.

## Required acceptance tests
1. Concurrent duplicate journal submissions create exactly one journal.
2. Concurrent matches cannot consume the same statement line or settlement evidence twice.
3. A failed audit append does not leave a silently posted journal; implement audit/outbox in the same transaction.
4. Reversal is permissioned, idempotent and cannot reverse another reversal.
5. Department and legal-entity access scopes are applied to journal reads and exports.
6. Accountant-approved chart of accounts and reconciliation tolerances are configured before live posting.
