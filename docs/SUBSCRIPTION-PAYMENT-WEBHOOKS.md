# Phase 22 — Subscription Payment Webhook Foundation

## Scope
This phase adds a provider-neutral webhook processing boundary for Barkalmo subscription payments. It is not the merchant checkout webhook path and must not post into merchant ledgers.

## Provider adapters
The service requires signature verifiers for M-Pesa and Paystack. Each verifier receives the original raw request bytes and headers, validates provider authenticity, and returns a normalized event. Provider-specific signature rules, secret rotation and timestamp/replay windows belong inside those adapters and must be tested against official provider specifications before staging.

## Durable inbox contract
The inbox must implement atomic `insertIfAbsent` keyed by `scope + provider + eventId`, and durable `markProcessed` / `markFailed`. Duplicate delivery is acknowledged without repeating subscription side effects. Failed events remain available for retry/reconciliation. Storage must retain minimal normalized metadata; do not store secrets or expose raw payloads in customer APIs.

## Processing
Supported normalized events:
- `subscription.payment_succeeded`: resolve the subscription using trusted provider references, then call the injected verified-payment transition.
- `subscription.payment_failed`: resolve the subscription and call the injected failure transition.
- `subscription.refund_recorded`: retain for reconciliation and fail into the review queue; this phase does not automatically issue refunds.

The browser cannot supply account IDs or subscription IDs. The trusted resolver maps provider references to the internal subscription and account.

## Financial safeguards
All inbox operations carry `barkalmo_subscription`. Amounts are integer minor units and currencies are normalized. Reconciliation must compare provider settlement evidence, subscription invoices and the subscription journal; do not infer settled cash from a checkout success callback alone. No manual financial adjustment, refund execution, payout or merchant-account action is implemented here.

## Outstanding
No real M-Pesa/Paystack signature adapter, secrets, persistent inbox, gateway route, retry worker, invoice/receipt generator, settlement reconciliation, or staging verification is connected. Provider checkout initiation remains an injected adapter from the subscription lifecycle service. Tests are authored but not executed.
