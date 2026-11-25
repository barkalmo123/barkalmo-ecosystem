# Phase 47 — Finance Database Persistence and Transaction Integrity

## Delivery status
This phase adds a PostgreSQL migration proposal and adapter conformance contract for the company finance service. It does not connect a database, execute a migration, mount routes or move money. Migration 007 follows the existing builder and merchant-commerce proposals and creates a dedicated company-books schema without changing merchant tables.

## Persistence model
- Chart of accounts: legal-entity scoped account codes, account type, currency, parent account and active/postable status.
- Journals and lines: draft-to-post transaction, same-currency lines, integer minor units, immutable posted entries and one reversing journal per original.
- Company entries: company-owned income, expenses, supplier invoices, expense claims and purchase requests.
- Budgets: department, month, currency, version and approval state.
- Suppliers: verification state; registration/tax/contact references stored as encrypted ciphertext supplied by the application/KMS layer.
- Approval requests: requester/decision separation, expected version and idempotency.
- Settlement evidence: provider-confirmed references and amounts; it does not represent a transfer initiated by Barkalmo.
- Bank statement imports/lines: statement digest and external line uniqueness; raw files remain in private object storage.
- Reconciliation matches: each settlement evidence item and bank statement line can be matched once.
- Audit and outbox: append-only audit history and retryable integration events.

## Accounting integrity
1. All money values are integer minor units. Currency codes are uppercase three-letter values.
2. Currency is stored per account, journal, line, budget, settlement and bank line. Different currencies are never summed or netted.
3. A deferred PostgreSQL constraint trigger checks posted journals at transaction commit: at least two lines, one currency, positive debit total equal to credit total, and active postable accounts.
4. The application creates a draft, inserts all lines and marks it posted inside one transaction. The database trigger is the final balance authority.
5. Posted journals and lines cannot be edited or deleted. Corrections use a reversing journal; a unique partial index prevents two reversals of the same original.
6. Idempotency keys are unique for the legal entity for journals, company entries, settlement evidence, approvals and reconciliation.
7. Budget and approval mutations use compare-and-swap version updates.
8. Matching uses one transaction, locks or atomically claims both unmatched rows, and is backed by unique constraints on each matched reference.
9. Journal, audit and outbox writes must commit or roll back together. A best-effort audit call after posting is not sufficient for production.

## Company / merchant / product boundaries
This schema uses barkalmo_company for company books only. Merchant customer funds, merchant settlement liabilities, refunds and payouts do not enter company income or expense rows. Merchant product databases remain their source of truth. Other product databases (Academy, LMS School, Community Hub, Careers, Code Studio, Investor Platform, offline company system and the separate database project) remain independent. Cross-product integration sends signed, verified event references through approved adapters; it does not share tables.

Payroll compensation and salary amounts remain under the separately permissioned payroll data service. General team views may expose paid/unpaid status only, never compensation amounts. Department filters must be applied in database queries before pagination, and finance permissions must be checked server-side.

## Deployment and migration safeguards
Before execution:
- Database owner confirms the target PostgreSQL instance, migration history and backup/restore plan.
- Accountant approves chart-of-accounts structure, account codes, opening balances, period policy, accounting basis and tax treatment.
- Security review approves database roles, encryption/KMS handling, legal-entity scoping, audit access and secret management.
- Developer validates migration against the actual PostgreSQL version, existing schema, extensions and migration runner.
- Tests cover balanced/unbalanced journals, duplicate idempotency, duplicate reversal, concurrent posting, approval self-decision, stale versions, concurrent reconciliation, rollback, audit/outbox atomicity and department-scope leakage.
- A reviewed rollback/forward-fix plan and monitored restore point exist.

The SQL migration is a proposal only. It has not been applied or tested against a live PostgreSQL server. No live bank feed, payment provider, payroll transfer, merchant payout or production route is enabled by this phase.
