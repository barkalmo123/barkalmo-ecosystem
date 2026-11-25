# Dedicated E-commerce Store Builder

Status: **interactive browser prototype**. This is a dedicated commerce-oriented builder, separate from the general-purpose Website Builder and from the public merchant storefront directory.

## Purpose and boundary

The general Website Builder creates informational websites and custom web experiences. The E-commerce Store Builder creates a shop experience with a product catalogue, store theme, customer-facing product cards, store identity, SEO fields and a storefront-specific preview. Approved merchants will eventually connect this builder to their Merchant Portal catalogue and store settings.

This page does not create a new independent company or separate payment product. It is a native service within the Barkalmo ecosystem.

## Current prototype features

- Dedicated storefront editor page at `/store-builder.html`.
- Store name, hero headline, description and call-to-action editing.
- Three visual theme directions: Modern Lilac, Midnight Boutique and Warm Minimal.
- Demo product catalogue with product name, price and category.
- Desktop and mobile storefront preview.
- Reorder hero and product sections.
- Store SEO title and description fields.
- Custom CSS field for styling experiments.
- Browser-local draft save and restore.
- Ecosystem service profile route to the dedicated builder.

## Explicitly not live

- No account authentication or cloud draft persistence.
- No connection to merchant catalogue tables or inventory API.
- No image upload or asset-picker integration.
- No public store creation, review or publication.
- No free subdomain allocation, custom-domain purchase or DNS/SSL provisioning.
- No cart, checkout, payment collection, tax calculation, shipping booking, order creation or customer account.
- No server-side usage quota, billing or payment enforcement.
- No production custom-code build execution.

The publish action is deliberately disabled as a real operation and explains the missing dependencies. Browser-local save is only a local prototype convenience.

## Required production sequence

1. Resolve authenticated merchant account and active tenant membership.
2. Load only storefronts the merchant is authorized to manage.
3. Connect catalogue, variants, inventory and media APIs.
4. Add editable page sections and theme tokens with server-validated schemas.
5. Implement preview builds in an isolated worker; do not execute merchant code in the control plane.
6. Add review and publish workflow; enforce store and product visibility on the server.
7. Add domain allocation, custom-domain verification, SSL and rollback.
8. Connect cart, stock reservation, checkout, verified payment events, order creation, shipping and customer notifications.
9. Enforce free-tier limits, paid upgrades and usage metering server-side.

## Preview safety

The preview page is an illustrative browser UI. It does not represent an operational checkout or published store. Custom CSS applies only to the local preview. Production HTML/CSS/JavaScript must be built in a disposable, resource-limited environment without access to platform secrets, internal networks or other tenants.
