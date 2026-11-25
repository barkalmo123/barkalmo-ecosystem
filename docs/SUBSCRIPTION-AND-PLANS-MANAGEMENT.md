# Phase 19 — Subscription and Plans Management Foundation

## Scope
This is a provider-neutral domain foundation for Barkalmo's own product subscriptions. It does not process merchant customer payments and does not activate subscriptions from browser redirects.

## Plan catalogue
The example catalogue names Free, Starter, Professional, Business and Enterprise, with monthly/yearly intervals. Prices and product entitlements are deliberately unconfigured placeholders except the zero-priced Free tier. Before checkout is enabled, approve KES prices and define the complete product/feature/quota map. The trusted plan resolver must return the exact shape consumed by `src/billing/entitlements.js`: `{ id, products: { [productId]: { features: string[], quotas: { [feature]: integer | null } } } }`.

## Lifecycle service
`createSubscriptionService` requires injected:
- `repository`: create, getForAccount, updateForAccount with optimistic `expectedVersion`, and listForAccount.
- `planResolver`: trusted server-side plan resolution.
- `paymentAdapter`: checkout creation adapter. Provider-specific M-Pesa/Paystack implementations are not included.

Operations include start (pending only), plan change request, verified-payment activation/renewal, past-due transition, grace-expiry suspension, cancellation now/period-end, and account-scoped reads. Repository create must enforce idempotency on account + idempotency key; update must be atomic and version-checked. Provider callbacks must verify signatures, merchant/account ownership, amount, currency, purpose and idempotency before calling `applyVerifiedPayment`.

## Entitlement and transition rules
- Only trusted server plan resolution can feed entitlement evaluation; browser-supplied plan, price, status or quota is never authoritative.
- A pending plan change is recorded, not applied immediately. A scheduler must apply it at the correct billing boundary with proration/refund policy explicitly approved.
- Grace-period expiry requires a trusted scheduled worker. The service exposes the guarded transition but no scheduler.
- Cancellation at period end preserves current status until a scheduler marks it cancelled at the period boundary.
- Suspension and cancellation must be enforced by product access checks; this module alone does not revoke product sessions or entitlements.
- Annual/monthly renewal period calculation is calendar-based UTC; business policy for leap-day/month-end handling should be confirmed in production adapter tests.

## Financial boundary
Barkalmo subscription revenue is distinct from merchant commerce: customer orders, merchant payment intents, merchant ledgers, refunds, settlements and payouts remain in their own commerce domain. Subscription payment adapters must use a distinct purpose and ledger/accounting route.

## Not implemented
No database engine, durable repository, unique idempotency constraint, provider SDK, M-Pesa/Paystack credentials, webhook verification, scheduler, invoices, tax, proration, dunning, notifications, or live checkout is configured. Tests are authored but not executed in this environment. No migration has been applied.
