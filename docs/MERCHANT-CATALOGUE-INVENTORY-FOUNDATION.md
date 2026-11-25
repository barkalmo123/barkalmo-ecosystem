# Merchant Catalogue, Inventory and Order-Line Foundation

Status: **contracts and migration proposal only**. This milestone does not create live storefronts or alter a database.

## Included records

- Categories with optional parent category and tenant-unique slugs.
- Product tags and tenant-scoped tag assignments.
- Products with price in integer minor units, currency, publication state and SEO metadata.
- Product variants with SKU, option values, price and inventory tracking.
- Append-only inventory movements; stock on hand is calculated as the sum of signed movements.
- Customer records with explicit marketing consent.
- Order line items that snapshot product name, SKU, quantity and price so historic orders remain accurate after catalogue edits.
- Shipping profiles and country-based shipping zones.

## Important rules

1. Every catalogue and inventory record is scoped to a merchant tenant. Backend authorization must verify active membership and role before any read or write.
2. Storefront publication is distinct from product publication. A product is publicly discoverable only when both its store and product are published and not suspended.
3. A draft, archived or suspended product must not enter public search indexes or sitemaps.
4. Product slugs and SKUs are unique within a tenant/store scope as defined by the schema. Public URLs must also include a stable storefront slug.
5. Prices and order totals use integer minor units and explicit ISO currency codes. Never use floating-point arithmetic for money.
6. Order lines preserve price and product-name snapshots. Product deletion must not rewrite historical orders.
7. Inventory is a movement ledger, not a manually overwritten quantity. Receipts, reservations, releases, fulfilments, returns, write-offs and adjustments are distinct movements. A stock correction is another movement.
8. The sample stock view sums movements. Production checkout must add atomic reservation logic, concurrency control, oversell policy and reservation expiry before relying on stock for availability.
9. Customer marketing consent defaults to false. Public search and analytics must never expose customer records or private order details.
10. Shipping zones are a configuration starting point, not a complete tax/shipping engine. Country-specific taxes, delivery providers, returns and consumer-protection requirements need separate review.

## Migration

`database/migrations/004_merchant_catalogue_inventory.sql` depends on migration 003. It creates catalogue, variants, tags, inventory movements, customers, order lines and shipping configuration. It enables RLS and revokes direct browser-role access.

**Do not apply either migration until the schema is reviewed, tenant authorization policies and API handlers exist, and a backup/staging migration plan is approved.**

## Remaining before live commerce

- Admin and merchant APIs for category/product/variant CRUD, bulk import and image upload.
- Product media integration with private asset storage, image transformations and moderation.
- Atomic inventory reservation/checkout and cancellation/return flows.
- Order-line total validation against order currency and amounts.
- Search indexing, filters, facets, category landing pages, canonical URLs, sitemap and structured product data.
- Tax, shipping carrier, delivery tracking, refund and return integrations.
- Tenant isolation, concurrency, pricing, inventory and order lifecycle tests.
