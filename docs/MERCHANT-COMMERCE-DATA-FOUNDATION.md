# Merchant Commerce Data Foundation

Status: **contract and migration proposal only**. No production database has been changed, no merchant accounts have been opened, and no payment provider has been connected.

## Lifecycle

1. A business owner submits an application.
2. Admin reviews it and records an explicit decision and reason.
3. Approval triggers an idempotent provisioning workflow: create a merchant tenant, owner membership, default storefront draft and onboarding task.
4. The merchant selects an available payment provider and country. Barkalmo creates a provider onboarding session through the provider's supported API.
5. Provider KYC/AML and capability checks remain the provider's decision. Store payment activation stays disabled until the provider confirms the required capabilities.
6. The merchant configures products, categories, tags, stock, shipping, tax settings and SEO; admin or automated policy reviews the storefront before publication.
7. Customer orders and verified provider events create ledger entries. Refunds, fees, reserves, chargebacks, settlements and payouts are separate auditable movements.

## Data boundaries

- Applications are not merchant tenants. A rejected application must not receive a workspace.
- A tenant owns its members, connected provider accounts, storefronts, orders and ledger.
- Every merchant API request must resolve a trusted account identity and verify active membership plus permission for the requested tenant and action. A tenant ID supplied by the browser is never proof of access.
- The provider's external account reference is stored; raw card data, bank credentials, secret keys, KYC documents and provider access tokens must not be stored in these records.
- Provider onboarding links and webhook signatures must be validated server-side. Webhook handling needs idempotency, replay protection and reconciliation.
- Ledger entries are append-only. Corrections are compensating entries, not edits or deletes. Displayed balances are derived from posted entries and pending holds, not editable balance fields.
- Orders snapshot currency and amounts. All amounts use integer minor units. Tax and shipping calculations require country-specific rules and review.
- Search indexing must exclude drafts, suspended stores, private customer data and non-public product details. Published products should expose controlled SEO metadata and structured data.

## Migration proposal

`database/migrations/003_merchant_commerce_foundation.sql` creates a private `commerce` schema with applications, tenants, memberships, connected payment accounts, storefronts, orders, append-only ledger entries and audit events. RLS is enabled and direct browser roles are revoked. This is intentionally backend-only until reviewed tenant policies and API routes are implemented.

**Do not apply this migration yet.** Review naming, retention, tax, accounting, provider and data-protection requirements first. Apply only through the approved migration and backup process.

## Still required before production

- Admin-only application decision service with immutable audit trail and idempotent tenant provisioning.
- Tenant-scoped authorization policies and tests for cross-tenant access denial.
- Provider-specific connected-account adapter, hosted KYC/onboarding, signed webhooks and periodic reconciliation.
- Product, category, tag, variant, inventory, customer, order-line, fulfilment, refund and shipping data contracts.
- Double-entry/accounting review, payout schedule and settlement reconciliation.
- Public search, sitemap, canonical URLs, SEO metadata, structured product data and abuse/moderation controls.
- Privacy notices, retention/deletion workflows, fraud controls and operational support.

## Provider reality

A merchant workspace can be created after Barkalmo approves an application. A payment-receiving connected account can only be created where a selected provider supports the country and the provider's onboarding/KYC requirements are met. The interface must show onboarding as pending until the provider confirms activation; Barkalmo must never imply that approval alone creates a bank account or guarantees payouts.
