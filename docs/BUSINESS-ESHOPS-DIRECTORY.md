# Business E-shops — Public Directory Foundation

**Status: interactive browser prototype only.** This milestone demonstrates the customer-facing discovery experience. It does not connect to merchant data, checkout, payments, orders, or live publishing.

## Customer experience
- Search shop names, product names, categories and shop descriptions.
- Filter by category and location; sort by business name.
- Browse shop cards and a product discovery grid.
- Open a shop preview with products and a proposed public URL.
- Responsive layout for desktop and mobile.

All five sample shops and their products are fictitious demonstration data embedded in the HTML. They must never be seeded into production.

## Production visibility contract
The public directory must return only records satisfying all relevant publication rules:
- merchant application approved and merchant tenant active;
- storefront status is `published`, not suspended or archived;
- product status is `published`;
- product belongs to the same tenant and storefront being displayed;
- product category is active/public and any inventory/availability policy is satisfied.

A merchant becoming suspended, restricted, closed, or a storefront/product being unpublished must remove it from public discovery promptly. Search results, cached pages, feeds and sitemaps must obey the same visibility policy.

## Data foundation and integration
The existing proposal migrations define the intended data sources:
- `commerce.merchant_applications` and `commerce.merchant_tenants` — approval and tenant lifecycle;
- `commerce.storefronts` — public store identity, slug, status and SEO metadata;
- `commerce.products`, `commerce.product_categories`, `commerce.product_tags` and `commerce.product_tag_assignments` — catalogue discovery;
- `commerce.product_variants` and inventory movement/balance structures — variant and stock availability.

Migrations 003 and 004 are proposals only and have not been applied. The directory must consume a versioned public API or a narrowly scoped server-side read model. Do not expose direct browser access to commerce tables or internal merchant/customer/financial records.

## API/read-model requirements
Suggested read endpoints:
- `GET /api/v1/marketplace/shops?q=&category=&location=&sort=&cursor=`
- `GET /api/v1/marketplace/products?q=&category=&location=&minPrice=&maxPrice=&cursor=`
- `GET /api/v1/marketplace/shops/{shopSlug}`
- `GET /api/v1/marketplace/shops/{shopSlug}/products?cursor=`

Return only public fields: shop display name, public slug, approved public description, public location label, logo/cover asset URL, category labels, product name/slug, public description, currency, price, publication status and availability label. Never return applicant contact data, legal/KYC documents, internal IDs where not needed, payment-provider references, ledger entries, payout/bank details, private customer records or staff permissions.

Use server-side validation, bounded pagination, rate limits, query-length limits, safe sort allowlists and parameterized queries. Search can begin with PostgreSQL full-text/trigram indexes; an external search index is optional and must be fed only by the public projection. Avoid leaking unpublished names through autocomplete, counts, facets or error messages.

## SEO and discoverability
- Canonical URLs should use stable shop and product slugs; resolve slug collisions safely.
- Generate sitemap entries only for published, indexable shops/products.
- Emit appropriate Product, Offer and LocalBusiness/Organization structured data only where the required facts are verified.
- Respect each record's SEO indexable flag, canonical URL, robots policy and noindex for drafts/private pages.
- Invalidate caches and sitemap entries on unpublish, suspension, price changes and deletion.
- Use accessible headings, image alt text, keyboard navigation and clear empty/error states.

## Commercial boundaries
This directory is discovery only. Checkout, order placement, delivery, refunds, tax calculation and payment processing require separate approved commerce APIs and verified payment-provider integrations. Do not imply that a merchant has a connected receiving account or payout capability until provider onboarding and capabilities have been confirmed for that merchant and country.

## Acceptance criteria before production
1. Automated tests prove inactive merchants, unpublished storefronts and unpublished/suspended products never appear in any public query.
2. Tenant isolation and public-field allowlists are tested.
3. Pagination, filtering, sorting, search, cache invalidation and sitemap generation are tested.
4. Accessibility, privacy, abuse/rate-limit, SEO and load tests pass.
5. Staging uses approved real merchant fixtures; demo HTML data is excluded.
6. Production rollout and merchant publication are explicitly approved.
