# Phase 20 — Effective Entitlements and Product Access

## Purpose
Resolve a user's effective plan from trusted subscription state and feed that plan into the existing entitlement engine and usage-metering boundary. Each product continues to own its business data and enforcement point; the ecosystem supplies a shared plan decision, not a merged database.

## Resolution policy
- A current, paid `active` subscription grants its trusted configured plan only within its current billing period.
- A period-end cancellation remains effective until the paid period ends.
- Pending, suspended, cancelled, expired, missing, or out-of-period subscriptions fall back to the trusted Free plan.
- Grace access is disabled by default. It can be explicitly enabled by server configuration and only applies to `past_due`/`grace` subscriptions with a valid grace deadline inside the billing period.
- A paid plan missing from trusted configuration fails closed; it does not silently grant Free or a browser-provided plan.
- Pending plan changes do not take effect until a trusted scheduler applies them at the approved billing boundary.

## Service adapters
`createEffectiveEntitlementService` requires:
- `subscriptionRepository.getCurrentForAccount({accountId})`
- `planResolver.resolve({planId, interval})` and `resolveFree()`
- `usageResolver.getUsage({accountId, productId, feature})` and `getUsageSummary({accountId})`
- Optional fixed server setting `allowGraceAccess` (default false).

It exposes `getEffectivePlan` for the existing Phase 17 usage metering repository contract, `authorizeFeature` for product feature/quota checks, and `summary` for account entitlement display. Browser-submitted plan IDs, subscription status, quota and usage are not accepted as authority.

## Product integration
Each product API must call this decision service before paid feature execution. Metered actions must still reserve quota atomically through the Phase 17 usage-metering service and commit/release through Phase 18 ledger workflows. UI hiding is not authorization. Do not trust product-local caches for final access decisions unless they are versioned and invalidated by subscription events.

## Product boundaries
The shared service returns entitlement decisions only. It does not merge Academy, LMS School, Code Studio, Community Hub, Barkalmo AI, Careers, Ordering, Investor Platform, merchant commerce, or other product databases. Merchant customer payments and merchant financial records remain separate from Barkalmo subscription billing.

## Not implemented
No durable subscription repository, Free-plan production configuration, event propagation, cache invalidation, API route mounting, product-specific middleware, background plan-change worker, payment provider, or production enforcement is connected. Tests are authored but not executed.
