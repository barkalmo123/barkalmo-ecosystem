# Barkalmo AI billing operational health

`createAiBillingOperationalHealth({ pool })` provides a read-only operational snapshot for the Barkalmo AI subscription billing schema.

It reports aggregate counts for stale checkout reservations, checkout states, webhook failures/retries/exhausted retries/stale processing locks, and subscriptions requiring payment attention. The snapshot contains no account IDs, emails, provider references, webhook payloads, saved-card metadata, authorization codes, or secrets.

The default stale checkout/webhook-lock threshold is five minutes; the default unchanged-subscription threshold is 24 hours. Both are bounded and configurable. The module performs three aggregate SELECT queries only. It does not retry, reconcile, activate, cancel, charge, or mutate any payment or subscription.

This is a service-layer building block, not yet an exposed admin endpoint. Before exposure, wire it behind the ecosystem's established super-admin/billing-operator authorization middleware and return only the aggregate snapshot. Do not infer authorization from a caller-supplied role field. The readout depends on the additive webhook retry migration being applied; no migration is applied by this change.
