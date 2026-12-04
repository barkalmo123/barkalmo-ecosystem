# Five-Workstream Ecosystem Consolidation

Date: 2026-12-04
Repository: `barkalmo123/barkalmo-ecosystem`
Target branch: `architecture/self-contained-ecosystem-modules`
Pull request: #59

## Objective

Deliver Community Hub, Careers, Ordering/Rides, Money Market/Investor and LMS School as first-party modules of one Barkalmo Ecosystem. They share the existing platform shell, central identity and authorization, root API gateway, existing runtime infrastructure, observability and design system. Each retains a separately scoped business domain and data boundary.

This is one coordinated release programme, not a claim that all five modules are already complete. Source files and route registries do not count as working integration until contract, security, build and runtime tests pass.

## Shared platform contract

1. **Repository and delivery:** all maintained source belongs in this repository and the same integration branch. No runtime calls to the former GitHub account, legacy module domains or separately deployed module backends after each module passes its cutover gates.
2. **Identity:** Ecosystem authentication is authoritative. APIs derive actor, role, capabilities and tenant membership from a verified central session. Do not trust browser-supplied role, tenant, owner or account IDs. No email-only account auto-linking.
3. **Authorization:** route-level capabilities plus object-level ownership and tenant checks; explicit revocation and membership-change behavior; auditable privileged actions; CSRF/origin protections for browser sessions.
4. **Data:** use the existing Ecosystem Supabase project and its domain schemas. Keep Community, Careers, Commerce/Rides, Investor and LMS data isolated by schema/domain and tenant. HR remains in its separate database. Family heritage system and Barkalmo DB v1.0 remain excluded.
5. **Runtime:** retain the three existing Render services (Ecosystem API, runtime worker and static preview). Do not create per-module Render services or change service ownership as part of this work.
6. **UX:** common Ecosystem navigation, responsive shell, typography, accessible controls, account/help patterns and navy/teal/aqua theme. Preserve specialist workspaces such as IDE, school portal, recruitment and finance screens.
7. **Payments:** central provider configuration and audit, but tenant/merchant/school-owned payment settings and ledger attribution. Never let a browser declare a transaction paid. Verify provider callbacks, amount, currency, account ownership and idempotency server-side.
8. **Release safety:** no production schema/data/secrets changes, legacy proxy removal, production deployment or merge without the applicable tests and explicit approval. Keep legacy routes fail-closed or isolated until the replacement is proven.

## Five coordinated workstreams

### A. Community Hub

**Current evidence:** first-party browser cleanup and central authorization/runtime helper modules exist. The old backend is still a standalone Express/Socket.IO server with local JWT/password/role logic and its own database-pool assumptions. Existing Community users are not yet linked to central Auth identities; the inspected Community user table had five profiles and zero linked Supabase Auth UUIDs. Existing RLS policies were incomplete on key tables.

**Build and integrate:**
- Convert the standalone server into an import-safe application/router factory with no import-time listener, pool, seed or timer side effects.
- Inject the existing API HTTP server, shared pool, verified central identity, storage, malware scanning, mail and AI services.
- Mount REST and Socket.IO below the first-party Community path; define WebSocket authentication, origin validation, authorization and shutdown ownership.
- Reconcile existing profile IDs and group memberships through an explicit reviewed identity-link process. Never infer identity by email alone.
- Implement and test profile, group, membership, grants, chat, files, notifications and call-signalling authorization.
- Resolve RLS policy gaps for the actual runtime database role before cutover.

**Exit gate:** no Community-local passwords/JWTs or external backend required; existing users and memberships reconciled; REST and socket contract tests, tenant/group access tests, RLS tests and browser smoke tests pass.

### B. Careers

**Current evidence:** central candidate/recruiter route families and Careers schema exist, but the legacy browser still expects its older route paths, Supabase bearer lifecycle and response wrappers. The central API does not yet cover every legacy capability, including certificates, team administration, inbox/replies, notifications and some legacy vacancy operations. The Careers proxy mapping remains.

**Build and integrate:**
- Introduce a typed first-party browser client using the central session and central route contract.
- Translate old payloads and response wrappers deliberately; do not rely on path-prefix rewriting alone.
- Complete candidate profile, CV upload/extraction, vacancy search, matching, application and withdrawal workflows.
- Complete recruiter vacancy drafting/approval, application review/stages, interviews, assessments and offer/hire handoff.
- Decide and implement supported equivalents for certificates, team, inbox/replies and notifications; remove unsupported legacy UI actions rather than leaving dead controls.
- Use the existing Careers domain schema and capability checks; connect notifications through the existing worker.

**Exit gate:** all supported candidate and recruiter journeys pass browser/API contract tests, central-session tests, upload access tests and cross-account/capability tests. Only then remove the Careers upstream mapping.

### C. Ordering, Commerce and Rides

**Current evidence:** central Commerce checkout/payment and Ride route families exist, but the old Ordering backend still exposes broader food catalogue, fulfilment, driver, location, customer support, refunds, finance and administration workflows. The legacy Ordering/Rides proxy mapping remains. The central eShop checkout dispatcher is not a drop-in replacement for the old Ordering server.

**Build and integrate:**
- Separate eShop marketplace, food/menu ordering, delivery/driver operations and ride booking into explicit domain contracts while retaining a shared Ecosystem shell.
- Map every retained legacy route to a central dispatcher, typed request/response, central principal, capability, tenant scope and audit event.
- Implement catalogue/menu, offers, customer checkout, payment verification, merchant fulfilment, preparation, assignment, driver delivery, location, notifications, customer messages, cancellation and refund request flows.
- Complete ride booking, driver availability/assignment, trip lifecycle, location and notifications under the existing Ride domain.
- Make payment initiation and provider callbacks server-owned, idempotent and attributable to the correct tenant/order. Preserve merchant-owned payment settings and configured commission rules.
- Add lifecycle/state-transition tests, replay/idempotency tests and cross-tenant order/driver tests.

**Exit gate:** end-to-end customer, merchant, driver, finance/admin and ride workflows pass. No order or ride can be read or mutated across tenant/ownership boundaries. Only then remove the Ordering/Rides upstream mapping.

### D. Money Market / Investor

**Current evidence:** legacy browser and standalone server expose their own registration/login/reset lifecycle, investment/account operations, assistance, payment/withdrawal, operations, finance, valuation and superadmin controls. No dedicated Money Market schema or central root dispatcher was found in the inspected shared database/platform. This is a financial domain and must not be mapped onto Commerce orders or merchant balances.

**Build and integrate:**
- Define an explicit domain model and schema proposal for investor identity links, investor profiles, account/position ledger, deposits, withdrawals, payment attempts, assistance cases, valuation/settings, finance operations and immutable audit events.
- Recover and document the legacy data model and transaction semantics before any migration.
- Design append-only or otherwise reconciled ledger postings with double-entry/accounting invariants, idempotency keys, reconciliation and reversal handling.
- Integrate central identity and fine-grained investor, operations, finance and superadmin capabilities.
- Verify payment webhooks and withdrawal approvals as server-side state machines with maker/checker separation where appropriate.
- Add independent authorization, ledger-balance, reconciliation, webhook replay, withdrawal and valuation tests.
- Do not create or apply production migrations until the schema proposal, backup, RLS policies and rollback plan are reviewed and approved.

**Exit gate:** approved domain schema and migration plan, central-auth parity, ledger invariants and payment/withdrawal security tests pass in an isolated test environment. Financial cutover requires explicit approval.

### E. LMS School

**Current evidence:** portal assets are packaged and the unsafe demo local admin/registration fallbacks were disabled. The LMS still uses a module-local JWT and standalone server after the SSO bridge. The operational school schema is not recovered in full; only billing/entitlement structures were found in the shared DB. Do not run guessed migrations or enable a portal against incomplete tables.

**Build and integrate:**
- Recover the exact legacy operational schema from a read-only schema export/source database and document every table, relation, tenant key and role.
- Reconcile school, staff, learner, guardian and account identities to central Ecosystem accounts and explicit school memberships.
- Convert the standalone server to an import-safe router/service factory injected with central pool, auth, storage, mail, AI and payment services.
- Replace module-local JWT acceptance with verified central sessions and school membership context.
- Implement tenant-scoped academics, classes, subjects, timetable, attendance, marks, homework, submissions, fees, salaries, files and administration using explicit repositories and permissions.
- Keep school payment provider configuration and settlement attribution tenant-owned; enforce school-level isolation for files, reports, background jobs and exports.
- Use the shared AI Engine with supported Gemini/Groq provider routing; no Anthropic dependency.
- Retain the legacy upstream until the full schema, API, identity, tenant and portal tests pass.

**Exit gate:** verified schema and migration plan; central session and tenant authorization; school workflow parity; upload/download and background-job isolation; cross-school negative tests; portal smoke tests. No production schema changes before approval.

## Integrated execution plan

### Track 0 — shared foundations (blocking all five)
- Establish shared central-session and capability contracts, error envelope, request IDs, audit format and tenant context.
- Establish common frontend client conventions, module path conventions and accessible design-system integration.
- Establish per-module route inventories and a generated route-coverage checklist.
- Add shared contract-test helpers for central auth, role/capability, tenant isolation, CSRF/origin, audit and idempotency.
- Add module readiness reporting that distinguishes source-present, API-integrated, data-ready, build-passing, runtime-smoke-passing and cutover-approved.

### Track 1 — parallel module implementation
Run A–E as parallel workstreams against the shared contract. Work that requires unresolved schema recovery or identity reconciliation remains blocked rather than being guessed. Each workstream owns its route map, UI parity, data mapping, tests and migration notes.

### Track 2 — integration and regression
- Build all module assets through the root build.
- Run unit, route-contract, API integration, security, accessibility and installer tests.
- Test one central login across role-specific workspaces and signout/revocation.
- Test deep links and same-origin assets/API/WebSocket paths under the canonical domain.
- Test cross-tenant denial and privileged-action audit for every module.
- Test all existing Render service build/start assumptions without changing live services.

### Track 3 — staged cutover
For each module independently: backup and approved migration (if needed), deploy only after explicit approval, smoke-test, monitor, retain rollback route, then remove legacy proxy only after evidence. Do not couple a financial or school-data migration to a frontend release.

## Single consolidated acceptance checklist

- [ ] All maintained module source and required assets are in this repository.
- [ ] No runtime dependency on the former GitHub account or module-specific hosts.
- [ ] One central sign-in/session and consistent signout/revocation behavior.
- [ ] Correct role/capability and tenant checks on every API, file, socket and background task.
- [ ] Existing accounts/data explicitly reconciled; no silent email-based linking.
- [ ] Each module's business workflows have route and UI parity evidence.
- [ ] No browser-controlled payment confirmation; callbacks and ledgers are idempotent.
- [ ] RLS and runtime-role access are verified in test environments.
- [ ] Root build, all tests, security checks and applicable desktop installer jobs pass.
- [ ] Same-origin preview smoke tests pass for each module and role.
- [ ] Render service topology remains the three existing services.
- [ ] Migration backups, rollback and operational monitoring are ready.
- [ ] Explicit approval received before merge, production migration, proxy removal or deployment.

## Current known blockers that must remain visible

- Community identity links and RLS policies are not yet complete.
- Careers legacy browser/API compatibility is not yet complete.
- Ordering/Rides workflow parity is not yet complete.
- Money Market schema and root API integration are not yet established.
- LMS operational schema and central-session cutover are not yet complete.
- Current CI workflows on the latest PR commit must finish and be inspected.
- Render live services still run the previously deployed main-branch version; PR changes are not live.

## Change control

This plan consolidates scope and acceptance criteria only. It does not authorize production DDL, data migration, credential changes, legacy proxy removal, PR merge or Render deployment. Keep PR #59 open and unmerged until all required evidence is reviewed and the user explicitly approves the release actions.
