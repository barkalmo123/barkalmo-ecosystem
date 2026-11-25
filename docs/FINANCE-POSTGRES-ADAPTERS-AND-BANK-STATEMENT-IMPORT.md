# Phase 48 — PostgreSQL Finance Adapters and Bank Statement Import

## Delivered
- src/finance/postgres-repositories.js: injected node-postgres-compatible pool adapters for transaction management, draft/post/reverse journals, bank statement imports and lines, atomic reconciliation, append-only audit and transactional outbox.
- src/finance/bank-statement-import.js: validates normalized statement rows, requires a trusted clean malware-scan result, hashes original bytes with SHA-256 in memory, persists encrypted bank-account reference plus normalized lines, and writes audit/outbox in the same transaction. Raw statement bytes are not stored in these tables.
- src/gateway/finance-bank-statement-routes.js: framework-neutral import route declaration.
- test/finance-postgres-adapters.test.js: transaction lifecycle and import input guard tests.
- HTML preview included.

## Important adapter boundaries
The adapter factory implements transaction, journal, bank statement, reconciliation, audit and outbox operations. It does not yet implement every repository in the full finance repository bundle (chart-account CRUD, company-entry, budgets, suppliers and approval repositories), nor does it replace the earlier in-memory orchestration adapters automatically. Those remain separate integration work.

## Integrity and safety
- Every multi-write operation accepts a transaction client; withTransaction pins one connection and commits or rolls back.
- Journal posting and reversal write journal state, audit and outbox together. The deferred migration trigger checks balance at commit.
- Reversal locks the original posted journal and is protected by the unique reversal index.
- Bank import uses a content digest and unique external line references. A repeated digest is treated as a replay; existing line references must have identical amount, currency, direction and timestamp. Every normalized transaction date must fall inside the declared statement period.
- Import requires an external malware scanner attestation of clean. Scanner integration and secure upload storage are not included.
- Reconciliation locks company settlement evidence and the statement line, requires a credit with matching amount/currency/provider reference, and relies on unique constraints to prevent double matching.
- Expired outbox leases can be reclaimed; delivery is at-least-once and consumers must be idempotent.
- Bank account references must be encrypted before adapter invocation by an approved KMS/encryption layer.
- The service does not parse arbitrary bank CSV/PDF formats; a trusted bank-format parser must normalize rows before calling it.

## Verification status
Tests are authored but have not been run in this repository or against PostgreSQL. No real database pool, connection string, migration, scanner, object storage, bank feed, payment provider or production route has been configured. Migration 007 remains unapplied. The import route is a declaration only and must be mounted behind authenticated server-side finance permissions, upload limits and CSRF/rate protections as applicable.

## Next work
Complete the remaining PostgreSQL repositories, wire the existing accounting orchestration to transaction-scoped adapters, add bank-format parser and secure upload/scanner integration, test migrations and concurrency against a disposable PostgreSQL instance, then build period close and role-scoped finance reporting.
