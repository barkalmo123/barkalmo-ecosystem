# Barkalmo AI billing operational health

`createAiBillingOperationalHealth({ pool })` provides a read-only operational snapshot for the Barkalmo AI subscription billing schema.

It reports aggregate counts for stale checkout reservations, checkout states, webhook failures/retries/exhausted retries/stale processing locks, and subscriptions requiring payment attention. The snapshot contains no account IDs, emails, provider references, webhook payloads, saved-card metadata, authorization codes, or secrets.

The default stale checkout/webhook-lock threshold is five minutes; the default unchanged-subscription threshold is 24 hours. Both are bounded and configurable. The module performs three aggregate SELECT queries only. It does not retry, reconcile, activate, cancel, charge, or mutate any payment or subscription.

The snapshot is connected to the existing admin dashboard `operations` section through the platform composition root. The dashboard route still requires the established `admin:dashboard:read` capability and trusted department scope; the adapter exposes only an allowlisted set of aggregate counters and an `attention_required` status. No separate endpoint or authorization scheme was added. If the additive billing tables are not present, the operations section degrades safely instead of exposing database errors. The readout still depends on the reviewed additive billing migrations being applied; no migration is applied by this change.


## Checkout authorization-storage recovery

When reconciliation confirms a successful checkout, subscription activation remains idempotent and is applied before optional reusable-card persistence. If storing the encrypted reusable authorization or recording the customer's renewal consent fails, the reconciler now leaves the checkout in a retryable reconciliation state instead of marking it paid/complete. A later bounded reconciliation pass re-verifies the same provider reference and retries persistence; it never initializes a new transaction or charges the customer. Only after the callback succeeds is the checkout marked paid. This avoids silently losing an explicitly requested auto-renewal setup after a valid one-time payment.
