# Company Finance Gateway API

This Fetch-standard adapter exposes the existing company finance domain service through the authenticated central gateway. It derives the actor from the gateway-verified identity subject and delegates authorization, legal-entity scope, department scope, segregation of duties and audit to the finance domain service.

## Routes

| Method | Path | Purpose |
|---|---|---|
| POST | /v1/finance/company/entries | Record company-owned income/expense evidence |
| POST | /v1/finance/company/settlement-evidence | Record provider-confirmed company settlement evidence |
| POST | /v1/finance/merchant-liability-evidence | Record merchant liability evidence separately from company revenue |
| POST | /v1/finance/budgets | Create a department budget |
| POST | /v1/finance/budgets/:budgetId/decision | Approve/reject a versioned budget |
| POST | /v1/finance/suppliers | Register supplier details through the encrypted domain adapter |
| POST | /v1/finance/approvals | Request purchase, supplier invoice or expense claim approval |
| POST | /v1/finance/approvals/:approvalId/decision | Decide a versioned approval request |
| GET | /v1/finance/dashboard?period=YYYY-MM&departmentId= | Read the finance dashboard under trusted scope |

## Security model
- Gateway routes require verified authentication and coarse capability checks.
- The dispatcher never trusts an actor supplied in a JSON body; it uses the verified identity subject.
- Strict body field allowlists reject client-supplied role/actor metadata and unexpected fields.
- The domain service remains authoritative for fine-grained permissions, department scopes and segregation of duties.
- Merchant liabilities are a distinct evidence operation and are never treated as company revenue.
- This adapter records evidence and decisions; it does not initiate bank transfers or merchant payouts.

## Composition
Register `companyFinanceGatewayRoutes` with the central gateway and dispatch finance product requests to `createCompanyFinanceDispatch({service})`. Supply the transaction-aware service from `createPostgresCompanyFinanceControl` and configure production identity, authorization, scope, audit, encryption/KMS and database adapters.

## Verification
Dispatch tests are authored but have not been executed. The central gateway route bundle is not yet mounted. Database migrations 007/008 remain unapplied; no live DB or payment provider was connected.
