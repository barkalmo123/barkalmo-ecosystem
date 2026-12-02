# Checkout Backend and Inventory Reservation

**Status: server-side domain module and adapter contract. No deployed API, DB adapter, migration execution or payment-provider connection is included.**

## What was added
`src/commerce/checkout.js` implements dependency-injected checkout orchestration. It validates a verified identity, storefront slug, idempotency key, basket lines, contact and delivery details; reloads published storefront/product/variant data from the repository; calculates totals from server-owned prices and tax/shipping adapters; reserves stock; creates a customer/order/order-line snapshots; and requests a tracking grant. It returns a minimal order result and a tracking grant.

## Repository adapter requirements
The production adapter must implement the repository methods documented in the module. `transaction(work)` must bind all `tx.*` methods to one database transaction. The following guarantees are mandatory:
- `findOrderByIdempotencyKey` scopes by authenticated customer, resolved storefront and key. Resolve the storefront before looking up a retry; do not trust a tenant ID supplied by the browser. A database unique constraint on the effective idempotency scope must resolve concurrent retries safely; catch unique conflicts and return the committed order.
- `findPublishedStorefront` joins the storefront to a merchant tenant and returns only `storefronts.status='published'` and `merchant_tenants.status='active'`.
- `loadCheckoutProducts` uses tenant/storefront scope and returns only published products and active variants; it ignores all browser prices, names, tenant IDs and currency.
- `quoteShipping` and `calculateTax` must use configured merchant rules and return integer minor-unit values in the storefront currency. If no valid rule exists, fail closed rather than inventing a zero rate.
- `reserveInventory` must be concurrency-safe. Use a row lock or conditional atomic update against available stock, create an expiring reservation with a unique order/source reference, and throw if any line cannot be reserved. The current migration 004 movement ledger and balance view alone do not implement this guarantee.
- Customer upsert, order creation, order-line snapshots, stock reservation and tracking-grant persistence must commit or roll back together.
- `createTrackingGrant` should return a high-entropy, short-lived token once; persist only a cryptographic hash and verify it with constant-time comparison. Never log the raw token.
- Do not log contact details, addresses, tokens, raw request bodies or payment credentials.

## Current schema alignment and gaps
The module aligns with the proposed `commerce.storefronts`, `merchant_tenants`, `products`, `product_variants`, `customers`, `orders` and `order_items` tables in migrations 003 and 004. Migrations 003–005 are proposals and remain unapplied. The existing orders table needs a reviewed migration before production to persist a checkout idempotency key, delivery method/address snapshot, reservation expiry and order lifecycle timestamps. Inventory reservations need a dedicated durable model or a rigorously specified reservation ledger/state machine; do not treat the current stock-balance view as a reservation engine.

## API integration boundary
The API gateway already provides route matching, token-authentication injection, authorization, rate limiting, body-size bounds and request IDs. A production route must be registered with authentication required and customer-scoped authorization, then dispatch to this service through a trusted PostgreSQL repository. No route is registered by this milestone because no production database adapter or deployed API runtime is configured.

Suggested route: `POST /v1/checkout/orders`. Require verified account identity and an idempotency key. Rate-limit by account and IP. Return 201 for a new order and 200 for an idempotent replay. Never accept payment success from the browser. Payment intent creation and webhook verification remain a separate next integration.

## Tests
`test/checkout.test.js` covers successful server-priced order creation, idempotent replay, unavailable merchant, invalid quantity, mixed currency, missing identity and unavailable product. These tests are authored but have not been executed in this environment. Run `npm test` after cloning/installing dependencies and add PostgreSQL integration/concurrency tests before release.

## Preview
Open `previews/checkout-backend-operations-preview.html` for the backend workflow and operational gates. It is an explanatory preview, not a live admin tool.


## Expired reservation worker

`src/commerce/inventory-reservation-expiry-worker.js` exposes a bounded `runOnce()` adapter that calls the database's atomic `commerce.release_expired_inventory_reservations(batchSize)` function. The database function uses row locking with `SKIP LOCKED`, writes idempotent release movements and marks reservations expired. The worker requires a service-role database pool and accepts no browser input.

**Deployment gate:** this worker is not yet attached to a scheduled Render Cron Job or a production scheduler, and migration 006 remains proposal-only. Do not claim that expired reservations are automatically released in production until the migration has been reviewed/applied and a scheduled worker has been configured with the dedicated commerce database credentials. Run it at a short interval (for example every minute) with a bounded batch and monitor failures.
