# Customer Checkout and Order Tracking

**Status: browser prototype and integration specification. No live checkout is enabled.**

## Scope
This milestone adds the customer-facing purchase journey for Business E-shops: product discovery, basket management, delivery/contact capture, payment-choice presentation, order confirmation and order tracking. The HTML prototype uses fictional Northstar Threads products and an in-memory cart. It does not call an API, persist a real order, reserve stock, calculate tax/shipping, send an M-Pesa prompt, collect card data or move money.

## Existing data foundations
The proposed commerce migrations already define:
- `commerce.orders` with tenant/storefront ownership, currency, subtotal, tax, shipping, discount, total, payment and fulfilment states (migration 003).
- `commerce.customers` and immutable order-line snapshots `commerce.order_items`, plus product/variant and inventory movement tables (migration 004).
- `commerce.payment_intents` linked to an order and a tenant-scoped connected payment account, with idempotency and provider-event inbox (migration 005).

Migrations 003–005 remain proposals and have **not** been applied. No new database table is introduced in this milestone.

## Production checkout sequence
1. Public discovery API returns only published products belonging to a published storefront and an active, approved merchant tenant. Never trust browser-supplied tenant IDs or prices.
2. Client submits product/variant IDs, quantities, storefront reference, delivery choice and an idempotency key. Server resolves the tenant/storefront from trusted records.
3. Server reloads current publication state, variant price/currency, inventory, shipping coverage and applicable tax/discount rules. Reject stale, unavailable, cross-tenant or mixed-currency baskets.
4. In one database transaction, lock or atomically reserve stock, create/resolve the tenant-scoped customer, create the pending order and immutable order-item snapshots. Recalculate all money in integer minor units. A retry with the same idempotency key must return the same logical order.
5. Create a payment intent only when the merchant has an enabled connected provider account with the required capability. For mobile money use the provider's supported checkout/prompt flow; for cards use provider-hosted checkout or tokenized SDK. Barkalmo must never store card PAN, CVV, PIN or OTP.
6. Verify provider webhooks cryptographically, deduplicate provider event IDs, enforce amount/currency/order matching and update payment state exactly once. A browser redirect is not proof of payment.
7. On verified success, confirm the order and enqueue customer/merchant notifications. On failure, expiry or cancellation, release the stock reservation idempotently. Define manual review for ambiguous provider states.
8. Customer order lookup requires an authenticated account or a short-lived, high-entropy tracking token delivered to a verified contact. Do not expose sequential IDs or another customer's address/contact details.
9. Merchant order actions are tenant- and role-scoped. Fulfilment events and customer-visible tracking updates are audited.

## API contract sketch
- `GET /v1/marketplace/products?...` — public published catalogue only.
- `GET /v1/storefronts/{slug}` — published storefront metadata.
- `POST /v1/checkout/quotes` — server-priced quote with expiry; no order created.
- `POST /v1/checkout/orders` — idempotent order creation and stock reservation.
- `POST /v1/orders/{orderId}/payment-intents` — create provider action for an eligible connected account.
- `GET /v1/customer/orders/{orderId}` — authenticated or verified-token customer view.
- `GET /v1/customer/orders/{orderId}/tracking` — minimal customer-safe tracking events.
- Provider webhook endpoints are separate, signature-verified server routes; never accept a client assertion of payment success.

## Financial and operational controls
- Keep currency per order; store amounts as integer minor units and snapshot the product name, SKU, quantity and unit price.
- Ensure total = subtotal + tax + shipping − discount and recompute on server.
- Stock reservation must be concurrency-safe; migration 004's movement ledger alone does not yet implement a reservation transaction or prevent overselling.
- Tax, delivery rates, serviceability, returns, cancellation windows, refunds and consumer disclosures need country/provider/business policy decisions before production.
- Do not assume M-Pesa, card acquiring or payouts are enabled. Provider onboarding, KYC/AML and supported-country/capability checks are provider-controlled.
- Apply rate limits, anti-bot controls, CSRF/origin protections where applicable, PII minimization, retention rules, audit events and notification outbox retries.

## Acceptance checklist
- [ ] Active approved merchant and published storefront/product checks enforced by server.
- [ ] Server recalculates price, currency, tax, discounts and shipping.
- [ ] Atomic stock reservation, expiry and release tests pass under concurrency.
- [ ] Idempotent order and payment-intent retries pass.
- [ ] Provider webhook signature, replay, amount/currency and duplicate-event tests pass.
- [ ] Customer ownership and merchant tenant-isolation tests pass.
- [ ] Accessibility, mobile and end-to-end checkout tests pass.
- [ ] Staging migration review and provider sandbox acceptance complete.

## Preview
Open `previews/customer-checkout-preview.html`. All sample data and order states are fictional and browser-only.
