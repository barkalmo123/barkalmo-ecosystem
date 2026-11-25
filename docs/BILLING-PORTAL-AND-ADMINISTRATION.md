# Phase 21 — Customer Billing Portal and Billing Administration

## Customer portal
The customer-facing read service uses only the verified account identity supplied by the trusted gateway. It returns the current billing summary and a bounded invoice history for that account. A browser cannot choose a different account ID. Subscription cancellation and plan changes continue through the dedicated subscription lifecycle service and must be mounted behind authenticated, capability-checked routes.

## Billing administration
Administrative queries require the injected trusted authorization adapter to grant `admin:billing:manage`. The service exposes subscription metrics, filtered subscription lists and a reconciliation queue. It is read-only: no manual activation, refund, price change, or financial journal mutation is exposed in this phase.

## Revenue separation
Every reporting repository call carries the exact scope `barkalmo_subscription`. Implementations must query only Barkalmo's own subscription invoices and payment journal. Merchant customer orders, merchant balances, refunds, settlements and payouts must remain excluded. A repository that cannot guarantee this scope must fail closed.

## Data adapter contract
The injected repository implements:
- `getCustomerBilling({accountId})`
- `listCustomerInvoices({accountId, limit, scope})`
- `getSubscriptionMetrics({scope})`
- `listSubscriptions({status, limit, scope})`
- `listReconciliationCases({limit, scope})`

All methods must enforce account/tenant isolation, bounded pagination, currency-aware aggregation and safe field projection. Do not expose provider secrets, raw webhook payloads, bank details, full payment credentials or internal risk notes to customer views.

## Outstanding
No persistent repository, invoice generator, tax treatment, route mounting, admin UI/API, provider reconciliation worker, export, or live revenue values are connected. The HTML preview is illustrative. Tests are authored but not executed.
