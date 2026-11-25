# Phase49 — Finance repositories and accounting-period controls

## Delivered in this phase
- Added operational PostgreSQL repository adapters for chart accounts, company entries, budgets, suppliers, approval requests and company settlement evidence in `src/finance/postgres-operational-repositories.js`.
- Added a dedicated accounting-period PostgreSQL repository in `src/finance/postgres-accounting-period-repository.js`.
- Added permissioned period administration in `src/finance/accounting-period-control.js`.
- Added proposed migration `database/migrations/008_accounting_period_controls.sql`.
- Added service-level tests in `test/accounting-period-control.test.js`.

## Period lifecycle
Periods are configured explicitly by an authorized finance administrator; no calendar year, fiscal year or monthly close assumption is hard-coded. Periods cannot overlap. Posting requires a configured open period containing the journal date. Closing uses a row lock and optimistic version check and is blocked while the period contains draft journals, submitted approval requests or unmatched company settlement evidence. Reopening requires a separate `finance:period:reopen` permission and a documented reason. Create, close and reopen repository operations write audit and outbox records in their database transaction.

The migration adds a database trigger as a backstop against posting into a closed or unconfigured period. Posting and close serialize on the accounting-period row lock. The migration is a proposal and is not applied.

## Financial boundaries and data handling
- All repository reads/writes are scoped to `barkalmo_company`.
- Merchant balances, payouts, refunds and customer funds remain outside the company books.
- Amounts use integer minor units and explicit ISO currency codes; currencies are not netted together.
- Supplier registration, tax and contact references must be encrypted by an upstream application/KMS adapter and supplied as ciphertext bytes. This repository layer does not implement key management or encryption; plaintext supplier references must never be passed to the bytea fields.
- Posted journal immutability and balanced totals remain enforced by migration 007's database triggers.

## Integration status and known limitations
This phase adds repository coverage and a period-control service, but does not make the entire finance system production-ready. The current operational adapter is an additional adapter layer; it still needs a full contract-conformance pass against the existing company-finance orchestration method signatures, and the double-entry ledger needs a single transaction-aware bridge that uses the Phase48 journal/audit/outbox adapters without a post-commit audit gap. The existing Phase48 journal repository methods and Phase46 orchestration still have different shapes. Do not treat the operational adapter as a drop-in production bundle until that bridge and contract tests are completed.

The period repository is designed to be injected into the period-control service. The finance gateway routes are not mounted. No database pool is connected, no migration is applied, no chart-of-accounts seed data is supplied, and no real accounting period is created. No bank statement parser, malware scanner, encrypted object storage, KMS, live bank feed, payment transfer, payroll transfer, merchant payout or statutory filing is activated.

## Verification
Tests were authored but not executed in a PostgreSQL environment. SQL migration syntax, trigger behavior, concurrent posting/close races, RLS/DB roles, isolation and backup/restore must be tested against a disposable PostgreSQL instance before production review.
