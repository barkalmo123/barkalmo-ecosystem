# Ecosystem Delivery Roadmap

Status labels: **Planned**, **In progress**, **Verified**. Work must not be marked verified without implementation evidence and tests.

## Ecosystem-wide upgrade
- [x] Define the cross-product upgrade programme and product coverage.
- [x] Decompose the former public-platform scope into independent ecosystem services; remove the standalone Barkalmo Digital Platform product entry.
- [x] Upgrade the ecosystem shell with interactive service profiles and clear readiness states.
- [x] Add service definition registry with intake, pricing, scheduling, rendering, access, time and authority metadata.
- [x] Document E-commerce Store Builder, Portfolio Builder, Business E-shops and Merchant Portal architecture.\n- [x] Build Business E-shops public directory browser prototype with shop/product search, category/location filters and shop previews; [ ] connect approved merchant/public product API, search indexing, SEO feeds and publication lifecycle.\n- [x] Build merchant onboarding and admin review browser prototype with application steps, review reasons and simulated decisions; [ ] implement authenticated application APIs, permission-checked decisions, immutable audit, notifications and idempotent workspace provisioning.\n- [x] Build merchant workspace browser prototype for storefront, catalogue, inventory, orders, customers, team roles, payment onboarding and finance; [ ] implement tenant-scoped APIs, server-side role enforcement, provider connections and immutable financial operations.\n- [ ] Complete repository, deployment, API and authentication inventory for all products.
- [ ] Connect trusted account experience and product-aware navigation.
- [x] Add configurable shared entitlement decision logic and permission-driven admin navigation foundations.
- [x] Add server-side service access policy for preview-first delivery, paid release, optional expiry and scoped authority override; [ ] connect persistence, audit, payments and protected file gateway.\n- [ ] Deliver durable usage metering, atomic quota reservations, billing and notifications.
- [ ] Modernize the complete admin workspace and product-scoped dashboards.
- [x] Establish shared UI tokens and interaction patterns for dashboards, login forms, validation, notices and destructive-action confirmations; [ ] roll out and accessibility-test across product screens.

## Phase 0 — Foundation
- [x] Create independent ecosystem repository.
- [x] Document product boundaries and integration principles.
- [x] Record security and delivery governance.
- [ ] Inventory existing repositories, deployments, APIs and owners.
- [ ] Record current production URLs and integration constraints.

## Phase 1 — Platform contracts
- [x] Define service registry format and environment configuration.
- [x] Define API versioning, shared error envelope, correlation IDs and timeout policy.
- [x] Define identity trust and account-linking contract.
- [x] Define event, notification and payment event contracts.
- [x] Define audit-event schema.
- [x] Define provider event verification, idempotency, refund, journal and payout contracts; draft merchant payments/settlement migration and finance operations preview. [ ] Implement provider-specific signature adapters, verified event posting, reconciliation, refunds, settlements and payout execution.
- [x] Add adapter-based Fetch gateway handler foundation with route allowlist, injected authz, rate-limit and dispatch contracts.
- [ ] Add architecture decision records for approved choices.
- [x] Add configurable entitlement decision engine foundation and granular permission-driven admin navigation catalogue.

## Phase 2 — Ecosystem shell and shared operations
- [x] Build initial responsive shell and service navigation foundation.
- [ ] Add service availability indicators based on real health checks.
- [ ] Add secure account entry points without bypassing product authorization.
- [x] Add feature flags and environment-specific configuration foundation.
- [x] Add reusable correlation, structured logging, log-redaction and health-check helpers.
- [ ] Connect a durable audit store, log collector, metrics backend and alerting.
- [ ] Add automated unit, integration and accessibility checks.

## Phase 3 — Product integrations
Integrate one product at a time after its API and access rules are confirmed:
- [x] Deliver first native public-platform shell: home, about, service discovery, Academy catalogue discovery, product directory, Hybrid Cyber overview and contact/account entry points; [ ] complete content/workflow parity and migrate Pory-era admin workflows before retirement.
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
- [x] Document website-builder requirements and add three starter templates.
- [x] Build initial browser prototype with visual content fields, responsive preview and custom HTML/CSS/JS editing.
- [x] Define hostname validation, test-only atomic allocator adapter contract and provider-neutral registrar/purchase interfaces.
- [ ] Build a full visual canvas with editable/reorderable sections and asset management.
- [x] Add verified-identity website project service with owner checks and optimistic versioning.
- [x] Add server-side API handler contract with token-verifier injection and ownership-safe routes.
- [x] Draft a private backend-only project/version storage migration.
- [x] Define tenant-scoped asset upload, MIME/size limits, scan-before-ready lifecycle and asset contract.
- [x] Implement PostgreSQL asset repository with per-account atomic quota reservations.
- [x] Implement provider-neutral S3-compatible private object-storage adapter using injected SDK commands and signer.
- [x] Add authenticated asset upload, completion/scanning, listing and deletion HTTP handler contracts.
- [x] Add owner-checked, short-lived signed preview URLs for ready assets.
- [x] Add a local-session media library with image previews, removal and HTML insertion.
- [x] Add a browser cloud-asset client for signed uploads, real upload progress, completion, listing, preview and deletion.
- [x] Add optional cloud mode to the media panel for upload progress, scan state, listing, approved preview, insertion and deletion.
- [ ] Wire cloud mode to the real account session and persisted website project ID.
- [ ] Configure private storage bucket, scanner provider and mount upload API routes; run integration tests.
- [x] Implement PostgreSQL pool persistence adapter with owner-scoped reads and transactional version writes; [ ] verify against a live staging database.
- [ ] Mount API handlers into the deployed backend and connect the builder UI.
- [ ] Review, back up and apply the storage migration to the approved database.
- [ ] Implement secure build/publish pipeline, rollback and per-site hosting isolation.
- [ ] Connect a durable free Barkalmo subdomain allocator, verification and abuse controls.\n- [x] Define merchant product, variant, category/tag, inventory movement, customer, order-line and shipping-profile contracts; draft catalogue/inventory migration and store-manager preview. [x] Build dedicated E-commerce Store Builder and Portfolio Builder browser prototypes. [ ] Connect merchant catalogue, cloud storage, publishing, domains, cart, checkout and entitlements; build public Business E-shops.\n- [x] Define merchant application, tenant, membership and provider-connected-account contracts; draft private commerce schema migration. [x] Prototype merchant application and review journey. [ ] Implement admin approval API, idempotent tenant/workspace provisioning and provider onboarding.\n- [x] Define append-only merchant ledger contract and draft ledger/audit tables. [ ] Implement verified event posting, reconciliation, refunds, settlements, payouts and statements.\n- [x] Define storefront publication and SEO metadata contract. [ ] Implement product/category/tag/inventory contracts, sitemap, structured data and ecosystem search.
- [ ] Select and contract a registrar/reseller provider; implement live domain search, registration, transfer and renewal APIs.
- [ ] Implement custom-domain verification, DNS management/guidance, SSL lifecycle and renewal reminders.
- [ ] Implement domain and hosting customer dashboard.
- [ ] Add server-side plan entitlements, quotas, usage metering and paid upgrades.

## Phase 5 — Barkalmo Creative Studio
- [x] Add an initial browser CV/resume editor with live preview and print-to-PDF workflow.
- [x] Add an editable application-letter starter-draft interface; [ ] connect authenticated Barkalmo AI generation.
- [x] Add local browser image filters, rotation and PNG export prototype; [ ] expand crop, resize, layers and advanced editing.
- [x] Define secure private asset-storage lifecycle and initial file policy.
- [x] Add PostgreSQL asset metadata repository and private S3-compatible storage adapter foundation.
- [ ] Connect private bucket, production malware scanning and plan-derived quotas.
- [ ] Add server-side usage metering for AI generations, exports and premium features.

## Phase 6 — Shared payments and notifications
- [x] Draft merchant payment intents, provider event inbox, double-entry journal posting, refund, reconciliation and payout-control foundations. [ ] Connect approved provider adapters and staging-tested operations.
- [ ] Payment orchestration for ecosystem subscriptions, credits and shared service billing.
- [ ] Email, SMS and in-app notification delivery.
- [ ] Usage and entitlement service with transparent customer usage history.
- [ ] Domain registration/renewal accounting and provider reconciliation.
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


## Phase 8 — Business E-shops customer commerce
- [x] Build customer basket, delivery/contact capture, simulated payment choice, demo order confirmation and customer tracking prototype; link it from marketplace preview.
- [x] Document production checkout sequence against commerce orders, customers, order items and payment intents.
- [ ] Implement public approved/published catalogue API, server-priced checkout quotes, tenant-safe idempotent order creation and atomic stock reservation.
- [ ] Implement provider-hosted/tokenized payment adapters, verified webhook processing, customer ownership checks, fulfilment tracking and notification delivery.
- [ ] Complete staging, accessibility, security, concurrency and end-to-end acceptance tests.
\n\n## Phase 9 — Checkout backend orchestration\n- [x] Add dependency-injected server-side checkout orchestration with verified identity requirement, server-owned product pricing, currency consistency, shipping/tax quote adapters, idempotency replay and stock reservation boundary.\n- [x] Add unit-test coverage for order creation, idempotency, unavailable shops/products, quantity validation, mixed currencies and missing identity.\n- [x] Document the transactional PostgreSQL repository contract and concurrency/security acceptance gates.\n- [x] Implement the PostgreSQL repository adapter, durable idempotency constraint, reservation schema and atomic stock reservation/release.\n- [x] Add protected checkout route declarations, HTTP dispatch adapter, idempotency header handling and account-scoped customer order retrieval; [ ] mount routes with a real identity provider and trusted capability adapter.\n- [ ] Run unit, PostgreSQL integration, concurrency and end-to-end tests; connect payment provider only after merchant capability checks.\n

## Phase 10 — PostgreSQL checkout persistence and reservations
- [x] Add PostgreSQL checkout repository adapter with transaction commit/rollback, tenant-scoped storefront/product reads, customer/order/order-line persistence and hashed tracking grants.
- [x] Draft migration 006 for checkout idempotency keys, delivery snapshots, inventory reservation state and restricted reserve/release/fulfil functions.
- [x] Correct the storefront composite unique key needed by tenant-scoped catalogue foreign keys in migration 003.
- [x] Add adapter tests for transaction boundaries, rollback and tracking-token hash persistence.
- [ ] Apply migrations 003–006 to disposable staging and verify clean ordered execution.
- [ ] Configure real shipping/tax policy adapters, trusted PostgreSQL pool, customer session provider and reservation-expiry worker.
- [ ] Add PostgreSQL concurrency tests for oversell prevention, partial reservation rollback, idempotency races, expiry/release and fulfilment.
- [ ] Register authenticated checkout API route and connect production customer/merchant workflows.


## Phase 11 — Authenticated Checkout API and Customer Order Access
- [x] Declare protected POST checkout and GET customer-order routes with separate capabilities.
- [x] Add gateway dispatch adapter with JSON validation, idempotency header checks and safe error mapping.
- [x] Add account-scoped order retrieval; return 404 when an order does not belong to the verified account.
- [x] Add dispatch and gateway authorization tests.
- [x] Document API request contract, security boundaries and deployment composition; add HTML preview.
- [ ] Configure approved identity-provider token verification for audience `barkalmo-api` and trusted account capability lookup.
- [ ] Mount the routes into a deployed API runtime with distributed rate limiting and fixed upstream dispatch.
- [ ] Configure PostgreSQL, shipping/tax policies and tracking notification delivery; run staging authentication, isolation and checkout tests.


## Phase 12 — Shared Barkalmo Account Identity Foundation
- [x] Define the stable shared account, external identity link and product membership contracts.
- [x] Add provider-neutral gateway trust adapter that validates verified issuer/audience/expiry claims and resolves a stable Barkalmo account ID.
- [x] Enforce product-scoped capabilities from a trusted server-side authorization repository; ignore provider token roles and email for authorization.
- [x] Add tests for untrusted/expired claims, unlinked and suspended accounts, capability checks and fail-closed verifier errors.
- [x] Document account linking safety, product data boundaries and identity-provider selection requirements; add HTML preview.
- [ ] Select and approve the OIDC identity provider and configure a vetted token-verification SDK.
- [ ] Implement persistent shared account and external identity link storage with unique issuer/subject mapping.
- [ ] Build verified registration, sign-in, email/phone verification, MFA, recovery, account linking/unlinking and session revocation.
- [ ] Implement persistent product capability and membership adapters; integrate products individually without merging their databases.
- [ ] Run cross-product account-isolation, account recovery, session revocation and security tests before production rollout.


## Phase 13 — Shared Account Lifecycle Domain Service
- [x] Add provider-verified account registration/reuse by immutable issuer and provider subject; no password handling or email-based account linking.
- [x] Add safe profile read/update operations with audit events.
- [x] Add second-identity linking with recent-authentication and verified-identity requirements.
- [x] Add account-scoped session revocation and recent-authentication-gated revoke-all operation.
- [x] Add lifecycle tests, implementation documentation and HTML preview.
- [ ] Implement repositories in the separate identity database project with unique identity constraints and transactional linking.
- [ ] Select and connect the approved OIDC provider, verification/recovery/MFA and session rotation.
- [ ] Mount authenticated HTTP endpoints and secure browser session/cookie/CSRF controls.
- [ ] Run lifecycle, recovery, revocation, account isolation and cross-product integration tests.

## Phase 14 — Shared Account API and Login Experience
- [x] Add authenticated profile read/update API dispatch using the verified gateway account subject.
- [x] Add verified identity-link dispatch that rejects identity assertions in browser JSON and requires trusted recent-authentication context.
- [x] Add account-scoped single-session revocation and a distinct recent-authentication-gated revoke-all route.
- [x] Add a provider-callback registration helper; keep provider login/registration callbacks outside browser-facing JSON routes.
- [x] Add route declarations, dispatch tests, integration documentation and an interactive HTML account-experience preview.
- [ ] Approve and configure an OIDC provider, trusted callback middleware and secure browser session/CSRF controls.
- [ ] Implement persistent account/session repositories and trusted capability grants in the separate identity database project.
- [ ] Mount the account routes in the deployed gateway; run unit, integration, security and cross-product SSO tests.

## Phase 15 — Shared Identity Data Contract
- [x] Define storage-neutral account, external identity, session and audit record boundaries for the separate identity/database project.
- [x] Specify atomic uniqueness for issuer + provider subject, account creation/linking, one-time session rotation, durable revocation and append-only audit events.
- [x] Document AccountRepository, SessionRepository and AuditRepository interfaces without assuming a database engine.
- [x] Add JSON schemas for account sessions and identity-security audit events.
- [x] Add an HTML preview and explicitly preserve separate product databases.
- [x] Remove an unused identity-count method from the lifecycle service's required repository interface.
- [ ] Connect the separate database repository to the GitHub installation and implement this contract in that project only.
- [ ] Validate the database engine's transaction/uniqueness guarantees, then implement adapters and integration tests.
- [ ] Implement refresh-token rotation, revocation propagation, retention, backup encryption and operational audit controls.

## Phase 16 — Identity Repository Conformance
- [x] Define stable identity repository error codes and safe response semantics.
- [x] Add machine-readable acceptance vectors for concurrent registration, identity conflicts, no email auto-linking, refresh-token replay, revocation, audit integrity and product-data separation.
- [x] Document the separate database project's conformance gates and failure behavior; add an HTML preview.
- [ ] Connect the populated identity/database repository and inspect its actual storage engine and transaction guarantees.
- [ ] Implement the Phase 15 repository interfaces in that separate project and execute the Phase 16 acceptance suite against real storage.

## Phase 17 — Usage Metering and Atomic Quota Reservations
- [x] Add server-side usage reservation orchestration using trusted effective-plan lookup.
- [x] Require durable atomic quota reservation with account/product/feature-scoped idempotency.
- [x] Add account-scoped commit/release operations and tests for quota denial, replay, inactive plans and fail-closed storage errors.
- [x] Document repository concurrency guarantees and add an HTML preview.
- [ ] Implement durable usage/reservation storage and immutable usage events in the approved billing/usage data service.
- [ ] Add reservation expiry/reconciliation worker and plan-change semantics.
- [ ] Run concurrency, idempotency, failure-recovery and cross-product integration tests against staging storage.
- [ ] Connect subscriptions, credits and approved payment-provider billing operations.

## Phase 18 — Usage Ledger and Reconciliation
- [x] Define an append-only usage event schema separate from merchant money/settlement records.
- [x] Add a usage ledger service for committed usage, account-scoped corrections and safe history projections.
- [x] Add tests for idempotent event writes, account isolation, adjustment references and bounded history.
- [x] Document repository constraints and reconciliation invariants; add an HTML preview.
- [ ] Implement persistent append-only storage with atomic idempotency and cumulative adjustment bounds.
- [ ] Build and schedule the expired-reservation reconciliation worker with exception queue and observability.
- [ ] Verify reservation-to-ledger consistency under concurrent and failure/retry scenarios in staging.

 
## Phase 19 — Subscription and Plans Management Foundation
- [x] Add a storage-neutral subscription contract and lifecycle service with account-scoped reads, optimistic version updates and injected trusted plan/payment adapters.
- [x] Define Free, Starter, Professional, Business and Enterprise catalogue placeholders with monthly/yearly billing and the existing entitlement-engine data shape.
- [x] Add pending checkout, verified-payment activation boundary, plan-change requests, past-due/grace/suspension and cancellation operations.
- [x] Document the separation between Barkalmo subscription revenue and merchant customer payments; add an interactive HTML preview and authored tests.
- [ ] Approve production prices, product entitlements, proration, grace-period and renewal policies.
- [ ] Implement durable subscription repository, account/idempotency constraints and provider-specific M-Pesa/Paystack verification adapters.
- [ ] Add renewal, pending-plan-change and cancellation schedulers, invoice/tax handling, dunning and notifications.
- [ ] Connect subscription state to product access enforcement; run unit, provider sandbox, concurrency, recovery and cross-product staging tests.

 
## Phase 20 — Effective Entitlements and Product Access
- [x] Resolve trusted active subscriptions into the existing entitlement engine's plan shape.
- [x] Fall back to the trusted Free plan for missing, pending, suspended, cancelled, expired or out-of-period subscriptions.
- [x] Preserve access through period-end cancellation; make grace-period access an explicit server-side opt-in with a bounded deadline.
- [x] Expose effective-plan lookup for Phase 17 metering, product feature/quota decisions and account entitlement summaries.
- [x] Add policy tests, documentation and an interactive HTML preview.
- [ ] Implement the durable current-subscription lookup and trusted Free/paid plan resolver in the approved billing data service.
- [ ] Integrate entitlement checks and atomic usage reservations into each product API; add subscription event propagation and cache invalidation.
- [ ] Validate product-by-product access behavior, account isolation, grace expiry, concurrency and staging rollback.

 
## Phase 21 — Customer Billing Portal and Billing Administration
- [x] Add account-scoped customer billing overview and bounded subscription invoice history.
- [x] Add permission-checked admin subscription metrics, subscription listing and reconciliation queue read services.
- [x] Enforce the explicit `barkalmo_subscription` reporting scope to keep merchant sales and merchant financial flows separate.
- [x] Add adapter contract documentation, authored tests and customer/admin HTML preview.
- [ ] Implement durable billing query repository, invoice records and currency/tax-aware reporting.
- [ ] Mount authenticated customer and admin APIs; enforce account identity and `admin:billing:manage` in the gateway.
- [ ] Connect provider event reconciliation, invoice generation, notification delivery and safe export.
- [ ] Run repository integration, permission, tenant-isolation and financial reconciliation tests before release.

 
## Phase 22 — Subscription Payment Webhook Foundation
- [x] Add provider-neutral M-Pesa/Paystack signature-verifier adapter boundary for subscription events.
- [x] Add normalized event validation and durable atomic inbox adapter contract.
- [x] Prevent duplicate event side effects and route payment success/failure through trusted subscription resolution.
- [x] Keep refund events in manual reconciliation review; no automatic refund execution.
- [x] Scope all records to `barkalmo_subscription`; keep merchant commerce ledgers separate.
- [x] Add documentation, authored tests and HTML operations preview.
- [ ] Implement official provider signature adapters, secret rotation and replay-window validation.
- [ ] Connect durable inbox, retry worker, gateway routes, invoices/receipts and payment notifications.
- [ ] Implement settlement reconciliation and staging tests; do not infer settled funds from browser or checkout callbacks.

## Phase 23 — Employees, Payroll, Careers and Team Collaboration
- [ ] Define employee, department, role, employment agreement, lifecycle and secure HR data contracts.
- [ ] Build employee directory, onboarding, profile and permission-scoped employee dashboard.
- [ ] Implement salary structures, payroll periods, individual salary calculations, deductions, approval workflow, payment execution adapter, payslips and payment audit.
- [ ] Implement employment changes, leave records, resignation, termination/job-ending workflow, effective dates, final dues and access revocation checklist.
- [ ] Connect Careers vacancies to workforce planning: approved requisitions can publish/update vacancies automatically; authorized admins can also create, edit, pause, close and reopen them.
- [ ] Connect recruitment applications, interview decisions, offers and accepted candidates to employee onboarding with explicit consent and audited conversion.
- [ ] Add team collaboration: projects, tasks, assignments, team spaces, shared files, internal discussions, calendar/meetings and notifications.
- [ ] Enforce least-privilege separation for HR, salary/payroll, hiring managers, employees and collaboration data.
- [ ] Keep HR/payroll data in its approved bounded repository; do not merge it into merchant commerce or shared identity stores.
- [ ] Add audit, privacy, retention, payroll reconciliation, access reviews and staging acceptance before production use.

 
### Phase 23 — Employee Operations initial foundation
- [x] Add employee lifecycle service with trusted permission checks, effective dates, optimistic version input and audit adapter.
- [x] Add salary/payroll draft validation using integer minor currency units and distinct compensation/approval permissions.
- [x] Require provider reference and payment timestamp before recording a payroll payment as paid; no transfer initiation is exposed.
- [x] Add approved-requisition Careers publish/update adapter boundary with auditable manual changes.
- [x] Add team collaboration work-item adapter boundary.
- [x] Add employee/payroll data contracts, permission-driven admin navigation entries, tests and HTML preview.
- [ ] Implement durable HR/payroll repositories, maker-checker policy, Kenyan statutory payroll calculations, payslips and payment-provider integration.
- [ ] Connect Careers requisitions, application-to-employee conversion and vacancy publication worker.
- [ ] Build collaboration backend for projects, teams, files, discussions, meetings and notifications.
- [ ] Implement employee exit access-revocation workflow across connected products and complete privacy/security review.


## Phase 24 — Employee dashboard and HR administration
- [x] Add account-resolved employee self-service boundary for own profile, leave requests, attendance and payslips; add HR leave review, attendance reporting and onboarding checklist controls.
- [x] Add interactive employee/HR dashboard preview and implementation documentation.
- [ ] Connect employee-account mapping, leave/attendance/payslip repositories and API routes; enforce row-level and manager team-scope authorization.
- [ ] Connect attendance source, leave policy/balances, approved payroll payslip generation and secure document delivery.
- [ ] Run unit, integration, authorization-matrix and accessibility tests; stage acceptance.


## Phase 25 — Payroll payment visibility and role-scoped compensation
- [x] Define team-wide status-only salary payment register without amounts.
- [x] Define amount visibility for department managers (assigned departments only), finance manager, CEO, directors and authorized administrators.
- [x] Add backend visibility service, conformance tests, documentation and preview.
- [ ] Connect trusted role/department resolver and tenant-scoped repositories; mount protected status and amount endpoints.
- [ ] Audit amount reads and verify API, export, pagination and UI field-exposure controls with automated tests.


## Phase 26 — Payroll visibility API and compensation audit
- [x] Add protected read-only team payment-status and restricted compensation route declarations.
- [x] Add gateway dispatch adapter that uses only the verified identity subject and validates query parameters.
- [x] Enforce trusted department scope in the status projection and require durable compensation-read audit append; fail closed when audit append fails.
- [x] Add implementation documentation and HTML API preview.
- [ ] Implement and connect durable HR employee/payment/payroll repositories, trusted role/department resolver and append-only audit repository.
- [ ] Mount routes in the real gateway, run unit/integration/security tests, and verify query-level department isolation, exports and pagination before production use.



## Phase 27 — HR workspace and payroll administration UI
- [x] Add responsive HR workspace with overview, employee directory, payment status, restricted compensation, payroll draft calculator and audit history views.
- [x] Add role-scoped demonstration views; salary values are absent from the team payment-status table.
- [x] Link Employees & HR and Payroll admin navigation to the workspace and include it in Vite multi-page build inputs.
- [x] Add workspace documentation and a matching HTML preview.
- [ ] Replace sample data and role selector with authenticated API calls and server-enforced permissions.
- [ ] Connect durable HR repositories, trusted role/department resolver and append-only audit storage; mount Phase 26 routes in the deployed gateway.
- [ ] Implement and validate real employee onboarding, payroll calculations, approvals and payslip workflows; run build, unit, integration and security tests before release.



## Phase 28 — HR repository integration contracts and payment evidence
- [x] Add runtime validation for required employee, payroll, payment-status, compensation, audit and optional self-service repository adapters.
- [x] Document database-level department scoping, atomic version checks, durable append-only audit and provider evidence guarantees.
- [x] Require provider reference and valid provider timestamp before recording a payroll payment result; pass evidence to repository.
- [x] Add repository contract tests, payroll evidence tests, documentation and HTML preview.
- [ ] Implement concrete adapters against the separately maintained database project's approved interface and persistence engine.
- [ ] Verify department predicates before pagination, atomic compare-and-swap, durable audit writes and payment evidence storage using integration tests.
- [ ] Add authenticated employee administration HTTP routes and mount them in the deployed gateway only after trusted identity/role resolution is wired.
- [ ] Execute the full test suite and build; perform security review before staging acceptance.



## Phase 29 — HR administration API contracts
- [x] Add protected route declarations for employee directory, employee creation, lifecycle changes, payroll draft creation and payroll submission.
- [x] Add framework-neutral HTTP dispatch with verified-identity actor derivation, strict path/body/query allowlists and client-safe errors.
- [x] Require trusted department scope resolution for employee directory access; pass effective scope to the repository before pagination.
- [x] Add endpoint preview and integration contract documentation.
- [x] Add HTTP contract tests; [ ] execute tests and build.
- [ ] Connect the separate approved database repository and implement durable HR adapters.
- [ ] Mount routes into the production gateway with trusted role/capability and department resolvers.
- [ ] Integrate identity-session revocation for employee termination and verified Careers requisition synchronization.
- [ ] Add provider-verified payroll evidence ingestion and approved payroll execution separately.


## Phase 30 — HR department management foundation
- [x] Add a department schema and persistence-neutral domain service for listing, creation, updates and soft archival.
- [x] Add protected HR department route declarations and framework-neutral HTTP dispatch.
- [x] Require trusted permission checks, audit reasons and expected-version updates; do not expose hard deletion.
- [x] Add domain and HTTP contract tests plus an HTML preview.
- [ ] Implement durable department repository with unique normalized codes, atomic compare-and-swap and dependency-aware archive guard.
- [ ] Validate department references during employee create/update and requisition creation.
- [ ] Mount HR department and employee routes into the actual gateway and trusted authorization pipeline.
- [ ] Connect the separately maintained database project when it is available to the linked GitHub connection.


## Phase 31 — Employee department assignment and transfer
- [x] Validate employee creation against an existing active department.
- [x] Add permission-gated department transfers with reason, expected version and audit event.
- [x] Add atomic employee-repository compare-and-swap transfer contract and protected HTTP route declaration.
- [x] Add authored domain tests, implementation documentation and HTML preview.
- [ ] Implement concrete department/employee repository adapters and enforce atomic transfer persistence.
- [ ] Mount the route in the real gateway with trusted capability resolution; execute unit, integration and authorization tests.
- [ ] Extend trusted manager scope and Careers requisition references using the same active department registry.


## Phase 32 — Department manager scope and reporting
- [x] Add trusted department-scoped team directory with sensitive compensation and personal fields removed.
- [x] Add department-filtered leave queue and employee-scope checks before leave decisions.
- [x] Add attendance reporting with trusted department predicates and explicit organization-wide HR scope.
- [x] Add protected manager route declarations, framework-neutral dispatch, authored tests, documentation and HTML preview.
- [ ] Implement concrete repository queries that filter team, leave and attendance data before pagination; enforce atomic leave-review version checks.
- [ ] Connect trusted manager role/department assignments, mount routes in the gateway and run authorization/integration tests.
- [ ] Connect actual attendance and leave-policy sources before production use.


## Phase 33 — Employee exit and access revocation
- [x] Add controlled resignation, termination and retirement exit cases with notice/effective dates, reason, approval and optimistic versioning.
- [x] Add clearance checklist and final-payroll review distinct from payment execution; do not automatically withhold legally due pay for nonessential asset returns.
- [x] Add central-session and product-membership revocation adapter boundaries with stable idempotency keys and retry-required state.
- [x] Add HR-approved Careers draft-requisition handoff; no automatic vacancy publication.
- [x] Add protected route declarations, HTTP dispatch contract, schema, authored tests, documentation and HTML preview.
- [ ] Connect durable HR exit/employee repositories, scheduled due-case worker, gateway route mounting and notifications.
- [ ] Connect verified account-to-employee binding, central session revocation and each product membership adapter; test partial failure and retry.
- [ ] Confirm Kenya employment-law, notice, final dues, leave encashment, statutory deduction and records-retention policies before production.
- [ ] Run automated tests and end-to-end staging acceptance.


## Phase 34 — Employee performance and development
- [x] Add measurable employee objectives with targets, due dates, weighting and progress.
- [x] Add department-scoped performance review cycles, ratings, manager submission and employee acknowledgement/comments.
- [x] Add probation records with confirm, extend and end-employment recommendations.
- [x] Add skills and training development plans.
- [x] Add evidence-backed promotion recommendations without automatic job-title or salary changes.
- [x] Add protected route declarations, performance schema, repository conformance contract, authored tests, documentation and HTML preview.
- [ ] Connect durable performance repository, employee-account binding and HR database adapters.
- [ ] Mount routes and build authenticated production UI with employee/manager/HR role views.
- [ ] Approve review calibration, confidentiality, employee response/appeal, probation and retention policies.
- [ ] Run automated tests and staging acceptance.


## Phase 35 — Organization-wide workforce planning
- [x] Add approved position establishment, employment type, department ownership and reporting-line cycle checks.
- [x] Add department headcount and compensation-envelope budget contracts with separate budget-read permission.
- [x] Add scoped staffing-gap analysis that subtracts open requisition coverage to avoid duplicate vacancy suggestions.
- [x] Add idempotent Careers draft requisition handoff and separate HR approval capability; no automatic publication.
- [x] Add schemas, repository conformance contract, authored tests, documentation and HTML preview.
- [ ] Implement durable position, budget and requisition-link repositories; enforce unique codes and atomic expected-version updates.
- [ ] Connect verified manager/reporting assignments, employee position assignment and approved budget workflow.
- [ ] Implement authenticated route dispatch and mount behind trusted capability/department resolvers.
- [ ] Connect the separate Careers API and test idempotency, draft approval, and publication lifecycle.
- [ ] Execute automated tests and staging security/accessibility acceptance.
