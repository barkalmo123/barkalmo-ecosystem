# Barkalmo Digital Ecosystem

**Motto:** Learn, innovate, hybrid cyber services.

Barkalmo Digital Ecosystem is the integration and experience layer for Barkalmo's independently maintained digital products and service lines. It is a coordinated platform—not a monolithic rewrite and not a container for the separate database project.

## Guiding principles

- Keep each product independently owned, versioned, deployable and maintainable.
- Integrate through documented, authenticated APIs and explicit contracts.
- Retire the former standalone public-platform product identity; distribute its capabilities into independent ecosystem services while preserving Pory.io as a migration source until acceptance.
- Treat the Academy and LMS School as distinct products.
- Give every service a clear user journey, access policy and operational owner.
- Build security, accessibility, observability and data protection into the foundation.
- Do not claim an integration is live until it has been implemented and verified.

## Product landscape

| Product / service | Responsibility |
|---|---|
| Ecosystem root experience | Shared navigation and discovery for independent services; not a separately sold or operated product |
| Hybrid Cyber Services | Online and physical cyber-service requests, job tracking and customer support |
| Barkalmo Academy | Course catalogue, enrolment, learning materials, assessments and certificates |
| LMS School | Separate school-focused learning and administration product |
| Code Studio | Programming workspace and supported execution environments |
| Barkalmo AI | AI assistant capabilities exposed through controlled service interfaces |
| Community Hub | Groups, messaging, calls, file sharing and community experiences |
| Website Builder | Visual/custom-code websites, templates, hosting and domain services | 
| E-commerce Store Builder | Business storefront creation, catalogue, cart, checkout and order operations | 
| Portfolio Builder | Personal and professional portfolios, galleries and SEO | 
| Business E-shops | Public searchable merchant storefronts and customer checkout | 
| Merchant Business Portal | Approved merchant workspace, products, staff, money flows, settlements and reports |
| Creative Studio | CV/resume builder, AI application letters and image editing |
| Careers | Vacancies, applications and recruitment workflows |
| Ordering Platform | Product/service orders, fulfilment and payment status |
| Investor Platform | Investment and business-opportunity workflows |
| Cybersecurity | Security services, education and supported security workflows |
| Data & Analytics | Data preparation, analysis, modelling, machine learning and reporting |

## Free access and paid usage

Building with Barkalmo and Creative Studio are planned as free-to-start services with configurable usage limits and paid upgrades/credits for higher usage. Custom-domain registration and renewal are separately priced third-party services unless a clearly stated promotion applies. Plan prices and quotas are not finalized in this repository.

## Shared operational foundation

The repository includes transport-neutral event delivery helpers, event subscription policy, correlation ID utilities, structured logging with credential-key redaction and health-check helpers. The new Barkalmo ecosystem Supabase project now has private append-only audit and access-control schemas, a database-enforced hash chain, scoped RBAC tables and a least-privilege backend role. The audit store is durable, but product event producers, alert delivery, log collection and metrics integrations are not yet connected.

## Repository boundaries

This repository contains ecosystem architecture, integration contracts, shared experience foundations and orchestration code as it is implemented. It does **not** absorb the independent Barkalmo Database v1.0 repository, nor does it replace the independent product repositories.

The database service is integrated only through approved APIs. No product receives unrestricted access to another product's data store.

## Backend runtime foundation

A Node.js 22 gateway host, TLS-verified PostgreSQL pool, Supabase Auth token verification, private capability/department resolvers, PostgreSQL-backed rate limiting, role administration, permission-driven workspace navigation and audit/security APIs are implemented. Browser sign-in uses Supabase Auth PKCE and sessionStorage. The central access-control database has an active system super-admin role and active assignments; do not run a bootstrap operation unless a specific account needs verification. The dedicated database role remains NOLOGIN until its password is configured. A Render API service is configured and its last observed runtime logs showed the API listening on port 10000 on 20 December 2026. Later build attempts have failed because the workspace build pipeline minutes are exhausted, so changes not yet deployed must not be treated as live. Several product adapters still require release and integration verification. See [Render and Supabase backend connection](docs/RENDER-SUPABASE-BACKEND-CONNECTION.md).

## Current status

This is the architecture and governance foundation. The website builder and Creative Studio now have early browser prototypes. Building with Barkalmo also has account-owned project/version service foundations, a PostgreSQL adapter, a proposed private storage migration, a tenant-scoped asset service, a PostgreSQL asset repository, an S3-compatible storage adapter, authenticated asset HTTP handler contracts, short-lived owner-checked preview URLs for security-approved files and a local-session builder media-library UI and a browser cloud-asset client and optional cloud-enabled media-library UI with signed upload and preview workflows. The database migrations remain unapplied; no bucket, SDK client, production scanner, deployed API mounting or browser cloud-sync is connected yet. Registrar integration, authenticated AI generation, remaining product integrations, live payment-provider connections, notifications and production deployment remain pending. Supabase Auth is implemented but still needs email-provider/redirect configuration and first-admin bootstrap. GitHub Actions on 2026-12-16 passed the platform integration tests and the complete test suite (1,523 tests passed, 0 failed, 0 skipped), as well as ecosystem verification, unified-module smoke tests and shared-upload security checks. This is CI evidence only: the latest Render deployment for the tested main commit failed to build, and production migrations, provider-backed end-to-end checks and deployment smoke tests remain release gates.

See:
- [Architecture](docs/ARCHITECTURE.md)
- [Product catalogue](docs/PRODUCT-CATALOG.md)
- [Creative Studio foundation](docs/CREATIVE-STUDIO-FOUNDATION.md)
- [Website project storage](docs/WEBSITE-PROJECT-STORAGE.md)
- [Website asset storage](docs/WEBSITE-ASSET-STORAGE.md)
- [Website asset HTTP API](docs/WEBSITE-ASSET-HTTP-API.md)
- [Website builder media library](docs/WEBSITE-BUILDER-MEDIA-LIBRARY.md)
- [Website builder cloud asset client](docs/WEBSITE-BUILDER-CLOUD-ASSET-CLIENT.md)
- [Ecosystem-wide upgrade programme](docs/ECOSYSTEM-UPGRADE-PLAN.md)
- [Delivery roadmap](docs/ROADMAP.md)
- [Barkalmo Connect central workspace governance](docs/CONNECT-WORKSPACE-GOVERNANCE.md)\n- [Observability and audit](docs/OBSERVABILITY-AND-AUDIT.md)
- [Security principles](SECURITY.md)
- [Decision records](docs/decisions/README.md)


## Unified portal and SEO

The consolidated public module directory is available at `/portal.html`. It uses `config/ecosystem-modules.json` as its module inventory, links current workspace foundations and labels integrations that are still pending. Public services have crawlable landing pages under `/services/`; `public/sitemap.xml` and `public/robots.txt` define search discovery and exclude private workspace URLs. See [Unified Portal and Product Consolidation](docs/UNIFIED-PORTAL-AND-PRODUCT-CONSOLIDATION.md). The portal is an experience layer: independent product databases and APIs remain separately owned. Do not retire the Pory migration source or change production DNS before parity and acceptance checks.
