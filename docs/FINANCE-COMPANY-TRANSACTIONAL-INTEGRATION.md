# Phase 51 — Company Finance Transactional Integration

## Delivered

src/finance/postgres-company-finance-facade.js bridges createCompanyFinanceControl to the Phase 48–49 PostgreSQL operational repositories.

- Company income/expense entries, budget creation/decisions, supplier registration, approval requests/decisions and settlement evidence are written through transaction-aware repository calls.
- Business row, append-only audit event and outbox event share the same PostgreSQL transaction. A failed audit/outbox insert therefore rolls back the business write.
- Budget creation now supplies a stable idempotency key through to the database uniqueness constraint; replays with changed allocation details are rejected.
- The service's post-operation audit callback is marked atomic and skipped to prevent duplicate post-commit audit writes.
- Department dashboards constrain company-entry and budget queries in SQL before pagination. Department IDs come only from the trusted scope resolver.
- Settlement counts are withheld from department-restricted dashboards because settlement evidence currently has no department ownership key; exposing a company-wide count would leak cross-department information.
- Supplier registration, tax and contact references are passed through an injected encryptSupplierReference adapter before persistence. This facade does not implement KMS or encryption itself.
- Amounts remain integer minor units; company scope is barkalmo_company; merchant balances and payouts are not company income.

## Composition

Call createPostgresCompanyFinanceControl({pool, operationalRepositories, authorization, scopeResolver, encryptSupplierReference, clock}) after creating the Phase 48 base repositories and Phase 49 operational repositories. The returned service is the finance control API. No database pool is created or connected at module load.

## Dashboard readiness

This phase adds the transactional service wiring and SQL-scoped reporting queries. It does not add a production finance dashboard screen, mount HTTP routes, or connect the application to a production database. The existing finance previews remain illustrative browser prototypes.

## Required before production

1. Apply migrations 007 and 008 only after backup, review and explicit approval.
2. Supply a production pool, trusted authorization/scope resolver and KMS-backed supplier encryption adapter.
3. Review repository row mappings and idempotency policy, especially supplier registration (the current service contract has no caller-supplied supplier idempotency key).
4. Run the full Node test suite, disposable PostgreSQL integration tests, rollback tests, concurrency tests and SQL permission/scope tests.
5. Add and mount authenticated finance routes and a real finance dashboard with role-aware data APIs.
6. Validate chart of accounts, opening balances and accounting policy with a qualified accountant.
7. Complete monitoring, backups, recovery, reconciliation and operational acceptance.

## Verification status

The new facade contract tests are authored but have not been executed. No live database was connected, no migration was applied, and no payment, payroll transfer or merchant payout was initiated.
