# Barkalmo Ecosystem Architecture

## 1. Purpose

The ecosystem provides a coherent entry point and integration model across Barkalmo products and services while preserving the independence of those products. It also hosts shared platform capabilities for new Barkalmo products, including website creation, domain services and creative tools.

## 2. Logical layers

1. **Experience layer** — responsive web experiences, navigation, service discovery and account entry points.
2. **Identity and access layer** — authentication integration, session validation, role and permission checks, and account linking under explicit trust rules.
3. **API and integration layer** — versioned API contracts, adapters, webhooks, idempotency and service-to-service authentication.
4. **Product layer** — independently deployed Barkalmo products with their own business logic and data ownership.
5. **Shared operational capabilities** — payment orchestration, notifications, audit events, usage metering, entitlements and observability, introduced through documented interfaces.
6. **Data services** — independent databases and product-owned stores, accessed only through authorized APIs.
7. **Hosting and delivery plane** — tenant-isolated website builds, static asset delivery, domain mapping, DNS and TLS lifecycle operations.

## 3. Product independence

The ecosystem repository must not become a dumping ground for product source code. Community Hub, Academy, LMS School, Code Studio, AI, Careers, Ordering, Website Builder and Creative Studio should retain clear product modules, ownership and deployment boundaries. Existing products remain separate repositories/deployments where they already exist or are established as separate projects.

A product may expose a versioned API and receive integration adapters here. The product remains authoritative for its own business rules and records.

## 4. Database boundary

Barkalmo Database v1.0 remains a separate project and repository. The ecosystem may call its documented service API where appropriate. It must not import its internal storage implementation, directly manipulate its files, or assume a shared schema.

Every integration must define:
- owning service and data controller;
- authentication and authorization requirements;
- request/response schema and version;
- timeout, retry and idempotency behavior;
- error mapping and observability;
- data minimization, retention and audit requirements.

## 5. Identity and permissions

Do not assume that a user authenticated to one Barkalmo product automatically has unrestricted access to every other product. Account linking and single sign-on require verified issuer, audience, subject, session lifecycle and explicit product authorization.

Use least privilege. Distinguish customer, learner, student, tutor, staff, administrator and platform-operator permissions. Privileged operations require stronger safeguards and auditable events.

## 6. Website builder and hosting architecture

Building with Barkalmo is a multi-tenant website creation and hosting product. Each customer site must have a tenant-scoped project, asset namespace, publishing configuration and domain mapping. Site content and customer assets must never be readable or writable by another tenant without explicit sharing.

The editor should support:
- template-based visual page composition and responsive preview;
- editable page content, design tokens, navigation and reusable sections;
- a custom-code workspace for supported HTML, CSS and JavaScript;
- draft, preview, publish, version history and rollback.

Custom code and build jobs are untrusted workloads. Execute builds in isolated, resource-limited workers with no access to platform secrets, internal control-plane services or other tenants. Enforce file-size, CPU, memory, execution-time and output limits. Apply upload scanning, content-security policies, safe headers and abuse controls. The publishing control plane must not evaluate customer code.

Free hosted subdomains must be allocated atomically from an approved Barkalmo-owned domain namespace, checked for uniqueness and reserved against takeover. Define suspension, release, recovery and dispute rules. Do not promise a particular free suffix until domain ownership and DNS configuration are approved.

Custom domains should be connected through domain verification (for example, DNS TXT challenge), ownership checks, controlled DNS instructions/records, certificate issuance and renewal monitoring. Protect against dangling DNS records and domain takeover. Domain registration and renewals must use a contracted registrar/reseller API or partner. A provider adapter should abstract availability search, registration, transfer, nameservers/DNS, renewal, expiry and provider errors. Do not represent Barkalmo as an accredited registrar without proof.

The domain dashboard must clearly distinguish domains purchased through Barkalmo from externally registered domains connected by the customer. Show registration term, initial price, renewal price, expiry date, DNS and SSL state before the customer confirms a purchase or renewal.

## 7. Creative Studio architecture

CV/resume documents and application letters are user-owned private documents. Provide editable structured content, template rendering, preview and export. AI drafting must use only information supplied or confirmed by the user; generated content is a draft, not verified biography. Users must review and approve before export.

Image editing should process files through a controlled browser or isolated processing service. Define supported formats, file-size limits, export limits, retention and deletion. Scan uploaded files and isolate per-user assets.

## 8. Freemium, entitlements and usage metering

Website building, Barkalmo subdomains, CV/resume creation, AI application-letter drafting and image editing are intended to have free access with usage limits. Paid subscriptions or credit packs may increase quotas and unlock premium capabilities.

Use a central entitlement interface with server-side enforcement. It should support product/feature entitlements, quota counters, billing windows, credit balances, add-ons, plan changes, grace periods and usage records. Never rely on browser-only limits. Meter separately where relevant: published sites, storage, bandwidth, build minutes, AI generations, image processing/exports and premium templates.

Commercial values (plan names, quotas, prices, domain registration/renewal charges and taxes) must be configurable and approved. A custom domain is a separately priced registration/renewal product unless an explicitly approved promotion says otherwise. Display recurring renewal cost and term before payment. Avoid silently charging for renewals; obtain and record the required customer authorization.

## 9. Payments and notifications

Payment orchestration must use provider-confirmed transaction states and verified callbacks/webhooks. Never treat a browser redirect as proof of payment. Keep provider secrets server-side.

Notifications must be consent-aware, deduplicated where appropriate and observable. A notification failure must not silently reverse a confirmed business transaction.

## 10. Deployment model

Deploy products independently. The ecosystem gateway or frontend must not require a coordinated release of every product. Configuration and secrets are environment-specific and must not be committed.

No production deployment is authorized by the creation of this repository. Deployments require an explicit reviewed plan and approval.

## 11. Initial implementation sequence

1. Establish repository governance and product inventory.
2. Agree API and identity contracts.
3. Build a minimal ecosystem shell with service registry and health-aware navigation.
4. Define entitlements, usage metering and payment boundaries.
5. Build website editor and publishing infrastructure with tenant isolation.
6. Integrate a registrar/reseller provider only after commercial and technical approval.
7. Build Creative Studio tools and safe AI drafting.
8. Integrate other products one at a time behind feature flags.
9. Add end-to-end, security, accessibility and operational tests before production rollout.
