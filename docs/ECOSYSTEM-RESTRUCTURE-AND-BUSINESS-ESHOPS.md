# Ecosystem restructuring and business e-shops

## Retire the former umbrella product name

The former customer-facing product named "Barkalmo Digital Platform" is being removed as a standalone product. Its public information architecture and services are being distributed into the ecosystem as independent service areas and product entry points. The ecosystem itself remains the shared parent experience; it is not another standalone service competing with its products.

The registry no longer contains the old main-platform product. The root ecosystem shell should become the common entry point with navigation to the individual services. Before the public domain is switched, migrate the Pory content, contact journeys, account continuity, SEO metadata, redirects, analytics, payments and notifications. Do not delete the Pory source or switch production routing until migration acceptance and explicit approval.

## Independent service areas

The service-definition registry describes each service's audience, intake, pricing model, scheduling, rendering, access rule, time policy, authority owner and capabilities. Service definitions are metadata; they do not by themselves activate a service or create a payment integration.

Core areas include:
- Hybrid Cyber Services and Cybersecurity.
- Academy and Data Analysis Classroom, separate from LMS School.
- Code Studio, Community Hub and Barkalmo AI as independent products.
- Careers, Ordering and Investor workflows.
- Data & Analytics, Digital Marketing, Web Development, Software Development and Professional/ICT Services.
- Website Builder, E-commerce Store Builder and Portfolio Builder.
- Business E-shops and the Merchant Business Portal.
- Creative Studio for CVs, resumes, application letters and image editing.

## Website, e-commerce and portfolio builders

The Website Builder creates general-purpose websites using templates, visual editing and a sandboxed custom-code workflow. It supports Barkalmo-hosted subdomains and connection or purchase of custom domains through an approved registrar/reseller.

The E-commerce Store Builder is specialized for online selling: product catalogue, variants, inventory, cart, checkout, coupons, shipping/tax configuration where supported, orders, returns/refunds, customer notifications and store analytics.

The Portfolio Builder is optimized for personal and professional presentation: profile, skills, work samples, project galleries, testimonials, contact links, accessible templates, SEO metadata and optional custom domain. It may share safe template/rendering infrastructure with the Website Builder but must have its own user journey and portfolio data model.

## Business e-shops and merchant portal

A business can register and apply for a merchant workspace. The workflow is:

1. Business creates an account and submits business profile, owner/representative details and required verification information.
2. Application enters a pending review queue. The merchant cannot receive live customer payments or publish a transactional shop before approval.
3. An authorized administrator approves, rejects or requests more information, with reason and audit event.
4. On approval, the platform automatically provisions the merchant tenant, default business workspace, store draft, role membership, onboarding checklist and payment-provider connected-account/subaccount onboarding request where supported.
5. The merchant completes provider-required identity/business verification and links an eligible settlement destination directly through the payment provider's secure hosted flow.
6. Once provider status, merchant approval and platform risk checks are all satisfied, the shop can be published and checkout enabled.
7. Merchant manages products, categories, tags, images, inventory, orders, staff, refunds, payment activity, ledger, settlements and reports in the merchant portal.

Automatic provisioning means Barkalmo creates the platform workspace and initiates provider onboarding after approval. It does **not** mean Barkalmo can automatically open a bank account, bypass KYC/AML, or guarantee a payment provider will approve a merchant. Payout destinations and sensitive financial credentials should be collected and tokenized by the payment provider, not stored as raw bank/card data in Barkalmo.

## Money flow and financial controls

Use a merchant-scoped financial ledger with immutable entries for customer charges, provider fees, platform fees, refunds, reserves, chargebacks, settlements and payouts. Reconcile ledger entries against verified provider events and settlement reports. Do not calculate a merchant's withdrawable balance from browser state or a mutable order total.

Each merchant must see gross sales, refunds, fees, net amount, pending settlement, settled payouts and downloadable statements. Platform administrators need role-separated access to reconciliation, disputes, fee configuration and payout holds. No single storefront operator should be able to alter ledger history or approve their own exceptional payout.

Payment-provider capability varies by country and provider. Select an approved marketplace/split-payment provider that supports merchant connected accounts or subaccounts, onboarding/KYC, split settlements, refunds and payout reporting for the intended operating countries before enabling real money movement.

## Search, SEO and customer discovery

Every public business shop should support:
- Unique title, meta description, canonical URL and social sharing metadata.
- Human-readable store and product slugs.
- Product names, descriptions, categories, searchable tags and structured product attributes.
- XML sitemap, robots policy and crawlable server-rendered or pre-rendered public pages.
- Product/business structured data where accurate and eligible.
- Image alt text, optimized image sizes, accessible navigation and mobile layouts.
- Search within the shop and ecosystem discovery pages, with filters for category, price, availability and location where applicable.
- Merchant-controlled business description, service area, opening hours and contact channels, subject to moderation.
- Index/no-index controls for draft, private, suspended and out-of-stock content according to policy.

SEO metadata is not a guarantee of ranking or immediate indexing. Public pages should be accessible without login; private merchant dashboards and customer account data must never be indexed.

## Tenant and security boundaries

Every merchant has a tenant identifier. All products, orders, customers, staff, financial records, reports and files are scoped to that tenant at the API and database layers. A merchant must never access another merchant's data by changing an ID in a URL. Platform support and administrators use audited, least-privilege access. Storefront customizations and uploaded assets are isolated and scanned.

## Delivery status

This document and the registry are planning/configuration foundations. Merchant verification, payment-provider connected accounts, ledger, settlements, storefront SEO, search indexing, and production provisioning remain to be implemented and tested. No real merchant accounts or payout destinations have been created.
