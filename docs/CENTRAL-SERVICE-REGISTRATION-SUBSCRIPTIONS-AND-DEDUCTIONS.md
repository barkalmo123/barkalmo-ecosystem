# Central service billing: registration, subscriptions and rendered-service deductions

## Scope

This is an additive design proposal for Barkalmo's central billing system. It does not replace merchant-owned payment providers or change merchant checkout. The schema proposal is in `supabase/migrations/20261202210000_platform_service_registration_subscriptions_and_deductions.sql` and is **not applied**.

## Charge categories

- `merchant_registration_fee`: one-time charge when a merchant, school or institution registers/activates a Barkalmo service such as LMS School, eShops or e-commerce. Each service can have its own fee and currency.
- `merchant_service_subscription`: recurring charge per registered service, with month, quarter or year intervals, renewal references, grace period and suspension state.
- `service_rendered_deduction`: deduction calculated against a verified payment for a service rendered. The snapshot records gross, rate, deduction, net, service, department, assigned employee and the exact fee-rule version.
- Existing `merchant_commission`, `tenant_subscription_fee` and `service_platform_fee` rules remain supported.

## Payment and activation rules

1. Super Admin configures each service's registration fee, subscription plan/interval, and deduction rule; service-specific rules override the global `*` rule.
2. Registration and subscription invoices use the central Barkalmo payment methods. Till and bank transfer evidence stays pending until Finance/Super Admin verifies it; Paystack success requires verified webhook plus independent provider verification.
3. A registration becomes active only after the required payment is verified and the normal service approval/provisioning checks pass.
4. A subscription period is extended only from a verified, amount- and currency-matched payment. Renewal failure moves to past_due/grace and expiry suspends the paid entitlement through a trusted scheduled worker.
5. A rendered-service deduction is snapshotted once per verified payment. Gross, deduction and net must balance exactly. Provider fees are recorded separately and never silently reduce the configured Barkalmo deduction.
6. Department/employee attribution comes from trusted service assignment records, not from the payer's request. Merchant service registration/subscription charges are Barkalmo revenue, not merchant sales proceeds.
7. Refunds/reversals require compensating ledger entries; they must not rewrite posted historical deductions.

## Outstanding integration work

The current central bridge has encrypted provider-account settings and configurable fee rules, but its intent table and checkout integration do not yet cover every service. Academy billing, LMS School subscriptions, merchant onboarding, eShops/e-commerce and HR daily service payments still need adapters into the common payment-intent/ledger lifecycle. Existing merchant-owned checkout and provider configuration must remain isolated.

## Deployment gate

This SQL is a proposal only. Review the service catalogue, actual merchant/tenant identity references, accounting treatment, registration prices, subscription plans and deduction recipients before applying it. Do not enable live billing until the provider adapters, webhook verification, idempotency, role checks, reconciliation, entitlement gating and end-to-end tests are complete.
