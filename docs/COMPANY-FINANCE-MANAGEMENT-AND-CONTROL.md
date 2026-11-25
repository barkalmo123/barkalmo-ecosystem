# Phase 45 — Company Finance Management and Control

## Scope
This phase introduces a framework-neutral finance orchestration service for Barkalmo as a legal entity. It covers company income and expenditure entries, department budgets, supplier onboarding, purchase/expense/invoice approval requests, provider-confirmed settlement evidence and a currency-separated management dashboard.

## Financial boundaries
- Company ledger entries use the explicit `barkalmo_company` scope.
- Supported source scopes identify company-owned revenue streams: Barkalmo subscriptions, Academy, Hybrid Cyber, Professional Services, Ordering and other company income.
- Merchant funds, merchant settlement liabilities, merchant payouts and merchant refunds are not company revenue. They are recorded only as separately scoped evidence and excluded from company totals.
- A payment webhook or checkout success is not proof of bank settlement. Settlement evidence requires provider/bank references and a settlement timestamp.
- This service never initiates transfers, supplier payments, refunds or merchant payouts.
- Separate product databases remain authoritative. Connectors must submit references and verified financial facts through explicit adapters; no cross-product database reads.

## Controls
- All access and department scope are resolved server-side.
- Mutations require an audit reason and durable audit adapter.
- Financial values are integer minor units with ISO currency codes. Reports aggregate per currency and never net different currencies.
- Budget decisions and approval decisions use optimistic versions.
- A requester cannot approve their own request.
- Supplier registration begins in pending verification; it is not a payment instruction.
- Statutory, tax, accounting classification and procurement thresholds remain configurable and require current Kenyan professional review before live use.

## Required adapters
Implement persistent repositories for ledger, budgets, suppliers, approvals and settlement evidence. Enforce unique idempotency keys and optimistic concurrency in the database. Audit append must be durable and fail closed. Add a settlement import/reconciliation process with statement-line matching, duplicate detection, exception queues and period close controls.

## Not included / production gaps
No database migration or adapter, bank feed, M-Pesa/Paystack settlement integration, invoice OCR, supplier verification, tax computation, accounting export, route mounting, UI integration or money movement is included. Route declarations are not a mounted API. Tests are authored but have not been executed in this environment. Do not use this foundation as a statutory ledger or as evidence that any payment has been made.

## Next acceptance work
1. Implement persistence with transactions, unique idempotency constraints and version checks.
2. Define chart of accounts and double-entry posting rules with a qualified accountant.
3. Add procurement thresholds, approval matrix and conflict-of-interest controls.
4. Reconcile provider transactions to bank settlement statements.
5. Add department dashboards and role-scoped finance UI.
6. Add period close, exports, backup/recovery, monitoring and independent security review.
