# Ecosystem Delivery Roadmap

Status labels: **Planned**, **In progress**, **Verified**. Work must not be marked verified without implementation evidence and tests.

## Phase 0 — Foundation
- [x] Create independent ecosystem repository.
- [x] Document product boundaries and integration principles.
- [x] Record security and delivery governance.
- [ ] Inventory existing repositories, deployments, APIs and owners.
- [ ] Record current production URLs and integration constraints.

## Phase 1 — Platform contracts
- [x] Define service registry format and environment configuration.
- [ ] Define API versioning, error envelope, correlation IDs and timeout policy.
- [x] Define identity trust and account-linking contract.
- [x] Define event, notification and payment event contracts.
- [ ] Define audit-event contract and retention policy.
- [ ] Define payment callback verification and idempotency contract.
- [ ] Add architecture decision records for approved choices.

## Phase 2 — Ecosystem shell
- [x] Build initial responsive shell and service navigation foundation.
- [ ] Add service availability indicators based on real health checks.
- [ ] Add secure account entry points without bypassing product authorization.
- [x] Add feature flags and environment-specific configuration foundation.
- [ ] Add automated unit, integration and accessibility checks.

## Phase 3 — Product integrations
Integrate one product at a time after its API and access rules are confirmed:
- [ ] Main Barkalmo platform / Pory.io entry points.
- [ ] Hybrid Cyber Services.
- [ ] Barkalmo Academy.
- [ ] LMS School (separate product).
- [ ] Code Studio.
- [ ] Barkalmo AI.
- [ ] Community Hub.
- [ ] Careers.
- [ ] Ordering Platform.
- [ ] Investor Platform.
- [ ] Cybersecurity and Data & Analytics service journeys.

## Phase 4 — Building with Barkalmo
- [ ] Finalize website-builder product requirements, templates and editor UX.
- [ ] Implement isolated website project storage, asset management and version history.
- [ ] Implement visual page editor, responsive preview and custom HTML/CSS/JS mode.
- [ ] Implement secure build/publish pipeline, rollback and per-site hosting isolation.
- [ ] Implement free Barkalmo subdomain allocation, verification and abuse controls.
- [ ] Select and contract a registrar/reseller provider; implement domain search, registration, transfer and renewal APIs.
- [ ] Implement custom-domain verification, DNS management/guidance, SSL lifecycle and renewal reminders.
- [ ] Implement domain and hosting customer dashboard.
- [ ] Add server-side plan entitlements, quotas, usage metering and paid upgrades.

## Phase 5 — Barkalmo Creative Studio
- [ ] Build CV/resume editor with editable templates and PDF export.
- [ ] Integrate AI application-letter/cover-letter drafting with user review and editable output.
- [ ] Build image editing tools, export pipeline and supported file formats.
- [ ] Add secure private file storage, deletion, malware scanning and quotas.
- [ ] Add server-side usage metering for AI generations, exports and premium features.

## Phase 6 — Shared operations and monetization
- [ ] Payment orchestration, subscriptions, credits and reconciliation.
- [ ] Email, SMS and in-app notification delivery.
- [ ] Usage and entitlement service with transparent customer usage history.
- [ ] Domain registration/renewal accounting and provider reconciliation.
- [ ] Centralized audit and operational dashboards.
- [ ] Backup, recovery and incident runbooks for each service boundary.

## Phase 7 — Readiness and release
- [ ] Threat model and independent security review.
- [ ] End-to-end, load, failure-mode and recovery tests.
- [ ] Accessibility and privacy review.
- [ ] Abuse prevention, tenant-isolation and custom-code sandbox tests.
- [ ] Domain lifecycle, DNS, SSL and renewal failure tests.
- [ ] Staging acceptance and rollback rehearsal.
- [ ] Explicit production release approval.

## Release rule

A Git push updates source control only. It does not authorize merging, provisioning paid infrastructure, changing DNS, registering domains, or deploying to production.
