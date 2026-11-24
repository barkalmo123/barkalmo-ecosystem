# Ecosystem Delivery Roadmap

Status labels: **Planned**, **In progress**, **Verified**. Work must not be marked verified without implementation evidence and tests.

## Phase 0 — Foundation
- [x] Create independent ecosystem repository.
- [x] Document product boundaries and integration principles.
- [x] Record security and delivery governance.
- [ ] Inventory existing repositories, deployments, APIs and owners.
- [ ] Record current production URLs and integration constraints.

## Phase 1 — Platform contracts
- [ ] Define service registry format and environment configuration.
- [ ] Define API versioning, error envelope, correlation IDs and timeout policy.
- [ ] Define identity trust and account-linking contract.
- [ ] Define audit-event and notification contracts.
- [ ] Define payment callback verification and idempotency contract.
- [ ] Add architecture decision records for approved choices.

## Phase 2 — Ecosystem shell
- [ ] Build accessible responsive shell and service navigation.
- [ ] Add service availability indicators based on real health checks.
- [ ] Add secure account entry points without bypassing product authorization.
- [ ] Add feature flags and environment-specific configuration.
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

## Phase 4 — Shared operations
- [ ] Payment orchestration and reconciliation.
- [ ] Email, SMS and in-app notification delivery.
- [ ] Centralized audit and operational dashboards.
- [ ] Backup, recovery and incident runbooks for each service boundary.

## Phase 5 — Readiness and release
- [ ] Threat model and independent security review.
- [ ] End-to-end, load, failure-mode and recovery tests.
- [ ] Accessibility and privacy review.
- [ ] Staging acceptance and rollback rehearsal.
- [ ] Explicit production release approval.

## Release rule

A Git push updates source control only. It does not authorize merging, provisioning paid infrastructure, changing DNS, or deploying to production.
