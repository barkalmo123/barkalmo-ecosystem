# Phase50 — PostgreSQL accounting service composition

## Delivered
- Added `src/finance/postgres-accounting-composition.js`, an explicit composition root that validates the finance repository bundle before exposing the double-entry ledger and settlement reconciliation services.
- Wired the PostgreSQL chart-account repository and journal adapter into `createDoubleEntryLedger`.
- Wired company settlement evidence, normalized bank statement rows and the PostgreSQL atomic reconciliation repository into `createSettlementReconciliation`.
- Added atomic-audit capability markers. The double-entry and reconciliation services no longer write a second post-commit audit record when the repository has already written audit and outbox records inside the business transaction.
- Routed reversal requests through the PostgreSQL journal reversal transaction, including the open-period guard.
- Preserved idempotent journal replay after a period has subsequently closed: an already-posted journal is returned before requiring the period to remain open.

## Atomicity and boundaries
Journal posting and reversal use the same pinned PostgreSQL transaction as the journal rows, audit event and outbox event. Reconciliation locks settlement evidence and bank statement rows and writes its match, audit and outbox in the same transaction. Company settlement evidence is normalized to company legal-entity scope; merchant funds are not included. The composition factory requires injected dependencies and performs no database connection at module load.

## What is not complete
This phase intentionally wires the double-entry journal and settlement reconciliation services only. It does not claim that `createCompanyFinanceControl` is fully production-wired. Its ledger, budget, supplier, approval and settlement method shapes still need a dedicated transactional facade and full SQL-level department scoping. In particular, department scope must be enforced by trusted server-side scope resolution and SQL predicates, not by UI filtering.

The operational repositories still need complete runtime conformance tests against a real disposable PostgreSQL database. The accounting-period migration and finance persistence migration remain proposals and have not been applied. No live pool, bank feed, money movement, payroll transfer or merchant payout is enabled.

## Verification
Added composition tests for repository-bundle validation, journal service wiring, normalized statement-line mapping and exact settlement matching. Tests are authored but were not executed in this environment. Before production, add PostgreSQL integration tests for row-lock contention, duplicate idempotency keys, one-reversal-only behavior, period-close/post races, audit/outbox rollback and authorization/department-scope isolation.
