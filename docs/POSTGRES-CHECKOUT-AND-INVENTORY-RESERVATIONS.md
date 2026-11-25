# PostgreSQL Checkout Repository and Inventory Reservations

**Status: adapter and migration drafted in source control. Migration 006 is NOT applied. No live database or API connection is configured.**

## Added
- `src/commerce/postgres-checkout-repository.js`: node-postgres-compatible adapter factory. It binds all repository calls to one client transaction, maps database conflicts, loads only published products from the selected tenant/storefront, persists customer/order/idempotency/order-line records, calls the atomic inventory reservation function, and creates hashed one-time tracking grants.
- `database/migrations/006_checkout_idempotency_inventory_reservations.sql`: order delivery/account snapshots, durable customer/storefront idempotency keys, inventory reservation headers/lines, hashed tracking grants, and restricted database functions for reserve/release/fulfil.
- Tests for transaction commit/rollback and tracking-token hashing.

## Transaction ordering
1. Resolve an active merchant and published storefront.
2. Check the customer + storefront + idempotency key.
3. Reload published product/variant prices from PostgreSQL.
4. Obtain configured shipping and tax quotes (the adapter requires explicit policy functions; it never guesses a zero amount).
5. Upsert the customer, insert the order and idempotency key, reserve stock, insert immutable order-item snapshots and persist the tracking-token hash.
6. Commit all writes together. Any failure rolls back order, key, inventory movements, reservation and line snapshots.

The order is inserted before the reservation because the reservation references the order. Both operations remain in the same transaction, so a stock failure removes the pending order as well.

## Inventory accounting model
The reservation function locks product variants in deterministic order, sums append-only inventory movements and checks availability before writing a negative `sale-reserved` movement. The variant row lock serializes competing checkout attempts for the same SKU. A durable reservation row records expiry and line quantities.

- Successful fulfilment marks the reservation fulfilled; the negative reservation movement remains as the stock deduction.
- Expired unpaid/failed reservations are released by `commerce.release_expired_inventory_reservations(limit)`, which writes a positive `sale-released` movement once and marks the reservation expired.
- A scheduled trusted worker must call the release function in bounded batches. No worker is configured here.
- Variant-less products and variants with `track_inventory=false` do not reserve stock. The business must decide whether every physical product must have a tracked variant before launch.
- Inventory movements remain append-only; corrections use compensating movements.

## Idempotency and concurrency
The unique key is `(account_id, storefront_id, idempotency_key)`. Concurrent requests may both initially see no key; only one can commit. The losing transaction rolls back and receives an idempotency conflict. The client should retry with the same key to retrieve the committed order. Never generate a new key for a retry of the same customer action.

The storefront composite unique index is explicitly added to migration 003 and ensured again by migration 006 because the existing catalogue migration uses tenant-scoped storefront foreign keys.

## Adapter configuration requirements
Create the adapter only with:
- A trusted PostgreSQL pool configured with TLS, bounded connection pool and least-privilege service credentials.
- A shipping policy function that validates destination, delivery method, serviceability and merchant rates.
- A tax policy function that returns a documented jurisdictional calculation.
- A verified customer identity from the existing account/session provider; do not pass browser-supplied account or tenant identifiers.
- A trusted scheduler for reservation expiry processing.

The adapter does not provide tax law, shipping coverage, provider payments, customer login, HTTP routes, notification delivery or production secrets. Tracking tokens are 256-bit random values; only SHA-256 hashes are persisted. Deliver the token once through a verified customer channel and avoid logs/analytics containing it.

## Important migration review
Migrations 003–006 are proposals and have not been applied. Before staging:
- Confirm all earlier migrations apply cleanly in order. Migration 003 now adds the composite storefront key required by migration 004's tenant-scoped product foreign key.
- Test migration 006 against a disposable copy of the target schema.
- Verify SQL function ownership and `SECURITY DEFINER` owner privileges. Functions are executable only by `service_role`; do not grant them to browser roles.
- Verify inventory movement uniqueness and historical stock balances. A negative opening balance must fail checkout.
- Add integration tests for concurrent reservations, partial multi-line failure rollback, reservation expiry, duplicate release, fulfilment and retry after an idempotency conflict.
- Add a durable scheduler/worker and monitoring for stuck reservations.

## Tests
- `test/checkout.test.js`: checkout domain rules and orchestration.
- `test/postgres-checkout-repository.test.js`: adapter transaction, rollback and tracking token hashing.
- `npm test` has not been executed in this environment. No PostgreSQL integration/concurrency test has been run.

## Next
Register the authenticated `POST /v1/checkout/orders` gateway route, connect verified customer sessions, configure explicit tax/shipping adapters, and run PostgreSQL staging/concurrency tests before enabling any merchant checkout.
