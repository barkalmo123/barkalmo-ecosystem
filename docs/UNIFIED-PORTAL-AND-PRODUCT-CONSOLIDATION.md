# Unified Barkalmo Portal and Product Consolidation

## Decision

Barkalmo should present one public entry point and one authenticated portal. Customers, learners, businesses, employees and authorized administrators should not need to bookmark a collection of unrelated product websites to find their workspaces.

The portal is the experience and navigation layer. It does not replace each product's domain model, database, security boundary or independent operational ownership.

## One portal, not one giant database

- One public homepage and searchable service directory.
- One public account creation and sign-in entry point.
- One authenticated workspace shell with navigation derived from server-verified permissions.
- Product areas open inside the common portal experience where technically supported.
- Product-specific APIs, data stores, background jobs and provider credentials remain separately owned.
- Cross-product operations use authenticated API/event contracts and audit trails.
- No product is activated merely because a card or route appears in the directory.

The central identity database stores accounts, identity links, role assignments, permissions, sessions and audit/security records. It is not a replacement for HR, payroll, finance, merchant, learning, community or Code Studio databases.

## Current portal implementation

- `portal.html` is the unified module directory.
- `config/ecosystem-modules.json` is the module inventory and readiness source.
- `src/portal/main.js` provides category filtering and text search.
- `src/portal/portal.css` provides the responsive portal presentation.
- Existing product pages are linked from module cards only where a page currently exists.
- Modules without a verified page remain discoverable and are marked as integration pending; they are not given fake dashboard links.
- The existing `workspace.html` remains the authenticated workspace handoff while the common workspace shell is expanded to host product views.

## Public search and SEO

Each public product/service has a crawlable static landing page under `/services/{module-id}/`. These pages are public information pages, not separate application dashboards. They include distinct titles, descriptions, canonical URLs, social metadata and Schema.org Service structured data.

The public sitemap is `/sitemap.xml`; crawler rules are in `/robots.txt`. Private workspaces are disallowed from indexing. SEO pages describe the service scope and state when integration is still pending; they must not claim unavailable products, payment processing, certifications or live workflows.

The sitemap and canonical URLs target `https://barkalmo.co.ke`. They must only be submitted to search engines after the domain points to the replacement Barkalmo public site and the pages are verified over HTTPS. Do not remove the current Pory site or change DNS until content parity, redirects, account continuity and production acceptance have been approved.

SEO quality work still required includes unique substantive content, internal linking, Search Console verification, analytics/consent configuration, image alt text, page performance, structured-data validation and ongoing content maintenance. Meta keywords are supplementary only; titles, useful content, crawlability, links and page experience matter more.

## Existing products and cloning boundary

The current connected GitHub account exposes the `barkalmo-ecosystem` repository only. The existing project repositories and their complete source trees are not available in this connection, so this increment does not pretend to clone source code that could not be inspected.

The integration strategy is:
1. Inventory each existing project repository, deployment, URL, owner, database, API and authentication contract.
2. Import or link the project source only after the correct repository is made available and its ownership/data boundaries are understood.
3. Preserve independent project databases and credentials.
4. Consolidate navigation and common UX in this repository.
5. Replace separate public URLs with portal routes only after feature parity, data migration, security testing and production acceptance.

## Module inventory

The module catalogue currently covers 39 modules: 22 public service/product areas and 17 restricted/internal workspaces. Public areas include Hybrid Cyber Services, Cybersecurity, Barkalmo Academy, LMS School, Data Analysis Classroom, Code Studio, Barkalmo AI, Community Hub, Careers, Ordering, Investor Platform, Website Builder, E-commerce Store Builder, Portfolio Builder, Creative Studio, Business E-shops, Merchant Portal, Digital Marketing, Data & Analytics, Web Development, Software Development and Professional & ICT Services. Restricted/internal areas include HR, payroll, finance, account and role administration, audit/security, organization, employee directory, departments, lifecycle, workforce, employee self-service, Barkalmo Database v1.0, the Offline Company System and the Barkalmo Family System.

Academy and LMS School remain distinct. Barkalmo DB remains a separate product. HR remains on its dedicated HR database. Staff and authority access remains invitation-only; public customer/business-client registration remains open.

## Release gates

- The unified portal builds and is served by the static preview service.
- Every public SEO route returns a real page and is included in the sitemap.
- Every private module is excluded from public indexing.
- All workspace links are checked against actual pages and server authorization.
- Public signup, login, session recovery and role invitation flows are end-to-end tested.
- Product APIs and databases pass readiness checks before their modules are marked connected.
- DNS and the old Pory deployment are changed only after explicit acceptance.
