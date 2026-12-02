# Barkalmo Ecosystem — Master Scope & Delivery Register

This is the continuity register for the whole ecosystem. It is deliberately broader than the current HR workstream. A listed foundation or preview is not a claim of production readiness. Each module must reach design, implementation, persistence, security, integration, testing, operational readiness and explicit production acceptance.

## Brand and platform architecture
- Retire the standalone product identity “Barkalmo Digital Platform” only after its capabilities have been redistributed and parity, migration, redirects, account continuity, payments, notifications and SEO are verified.
- Keep Barkalmo as the umbrella ecosystem brand.
- Keep the public Pory site at barkalmo.co.ke until replacement is approved.
- Separate product services and data stores; integrate through documented APIs/events, not shared-table shortcuts.

## Product and service coverage

| Domain | Required scope | Delivery position |
|---|---|---|
| Core ecosystem shell | Landing, product directory, navigation, account entry, user settings, notifications, help, accessibility, mobile responsive | Foundations exist; production integration pending |
| Identity and access | Shared account contract, secure sessions, MFA/recovery, social sign-in, role/permission management, consent, audit, product entitlements | Contract/API foundations; live identity and Pory continuity pending |
| Hybrid Cyber | Walk-in/customer operations, service catalogue, queue/ticketing, payments, inventory, receipts, staff shifts, reporting | Planned integration |
| Academy | Courses, tutors, enrolment, payment, LMS content, quizzes, certificates, attendance, learner support | Separate Academy product; integration pending |
| LMS School | School/learner/teacher/parent workflows, classes, timetable, assessments, reports, fees, communication | Separate product; integration pending |
| Code Studio | Multi-language editor/runtime, projects, templates, offline desktop mode, collaboration, deployment | Separate product; runtime expansion and offline packaging pending |
| Barkalmo AI | AI assistant, model/provider routing, user quotas, safe tools, document/CV assistance, analytics/recruitment support | Separate product; provider integration and governance pending |
| Community Hub | Chat, groups, calls, files, moderation, notifications, identity bridge | Separate Render product; auth/email/provider integration pending |
| Careers | Vacancies, requisitions, AI drafting, candidate living profile, CV parsing, applications, matching, interviews, offers | Foundations built; production adapters pending |
| HR and workforce | Org structure, workforce planning, employee records, onboarding, performance, attendance, leave, exit, payroll controls, lifecycle events | Phases 23–41 foundations; adapters and live UI pending |
| Attendance and shifts | Clock-in/out, shift planning, employee assignments, leave balances, approvals, department reports | Phase 43 foundation; timezone/policy/reconciliation integration pending |
| Asset management | Asset register, serials, warranties, custody, assignment, return, incidents, exit clearance | Phase 42 foundation |
| Payroll | Salary records, period processing, statutory calculations, approvals, payslips, payment evidence, reconciliation, audit | Phases 23–44 foundations; verified Kenya statutory engine, adapters and provider integration pending |
| Company finance control | Company income/expenditure, budgets, supplier records, purchase/expense approvals, settlement evidence, currency-separated reports | Phase 45 foundation; Phase 47 schema proposal; Phase 48 transaction-scoped adapters; Phase 49 adds operational repository coverage for chart accounts, company entries, budgets, suppliers, approvals and settlement evidence; full contract-conformance bridge, accountant approval, DB execution and live UI pending |
| Double-entry accounting and reconciliation | Chart of accounts, balanced journals, immutable reversals, bank statement matching, settlement exceptions, audit | Phase 46 orchestration + Phase 47 schema proposal + Phase 48 transaction-scoped journal, bank import and reconciliation adapters; Phase 49 adds explicit accounting-period repository/service, configurable period boundaries, overlap prevention, close blockers, versioned reopen controls and migration 008 proposal; Phase 50 adds a composition root wiring the double-entry ledger and settlement reconciliation to PostgreSQL adapters, with audit/outbox kept in the business transaction and journal reversal routed through the atomic adapter. Phase 51 adds a PostgreSQL company-finance facade for income/expense entries, budgets, suppliers, approvals and settlement evidence; it writes business/audit/outbox records transactionally and applies department scope in SQL for entry/budget reporting. Supplier encryption remains injected, settlement aggregates are withheld from department-restricted views, and migration execution, live adapters, authenticated routes, production finance UI, concurrency tests and production verification remain pending |
| Team collaboration | Employee directory, projects, tasks, workspaces, internal communication, file sharing, calendar, approvals | Integration contracts planned; live collaboration product separate |
| Ordering and fulfilment | Catalogue, orders, workflow, dispatch, delivery, refunds, customer updates | Foundations; operational integration pending |
| Investor platform | Investor onboarding, packages, disclosure, contributions, statements, reporting, compliance | Planned; no investment or payment execution enabled |
| Website Builder | Templates, custom code, preview, publish, hosting, free subdomains, custom domains, SSL, backups, usage limits | Builder foundation; hosting/domain automation pending |
| E-commerce Store Builder | Store themes, products, catalogue, checkout, tax/shipping, order management, publish | Builder foundation; production commerce integration pending |
| Business E-shops marketplace | Merchant applications, admin approval, merchant workspaces, storefronts, merchant accounts, payment onboarding, money-flow reporting, marketplace discovery | Foundations; KYC/provider/payout integration pending |
| Portfolio Builder | Personal/business portfolios, templates, publishing, custom domain options | Builder foundation; production publishing pending |
| Creative Studio | Image editing, design assets, exports, AI assistance, free limits and paid tiers | Preview/foundation; editor integration pending |
| Web Development and Software Development | Project intake, code studio workflows, delivery, versioning, support, client portals | Planned integration |
| Data Analytics and classroom | R/Python/Stata/SPSS analysis, training, dashboards, ML, datasets, reports, classroom management | Service scope defined; operational workflows pending |
| Digital Marketing | Courses, campaign services, content, analytics, client approvals, reporting | Service scope defined; operational workflows pending |
| Professional Services | Client onboarding, service requests, proposals, contracts, milestones, invoices, delivery and support | Planned |
| Billing and entitlements | Plans, usage metering, free quotas, upgrades, invoices, provider webhooks, reconciliation | Contract and webhook foundations; live provider integration pending |
| Domains and hosting | Domain search/registration, DNS, SSL, hosting, renewals, support, custom-domain mapping | Planned provider integration |
| Analytics and reporting | Cross-product metrics, operational reports, financial dashboards, audit and exports | Foundations; governed data pipelines pending |
| Cybersecurity and governance | Secure development, secrets, threat monitoring, backups, incident response, privacy, retention, compliance | Cross-cutting acceptance work; production controls pending |
| Offline company system | Local server, synced computers, offline login/operations, sync/reconciliation, desktop deployment | Separate project; implementation pending |

## Central gateway and isolated product-adapter boundary (2026-11-25)

- The account-administration gateway now delegates operation-level permissions to its domain service. The service distinguishes account read from account management, so a manager-only account administrator is not incorrectly blocked by a route-wide read capability.
- The default platform composition accepts an optional absolute-path `BARKALMO_PRODUCT_ADAPTER_MODULE`. Its factory receives the trusted central access resolver interface, but not the central database pool. Product dispatchers are allowlisted for account administration, HR employee operations, HR payroll visibility and company finance.
- Product adapters remain disabled unless explicitly configured. Each adapter must own and secure its own product database connection, enforce its domain service permissions and audit writes. No HR, payroll or finance records are copied into the central access-control database.
- This is an integration seam, not a claim that those product databases are already connected. Account invitations/identity linking, employee operations, payroll visibility and company finance remain unavailable until their product-specific repositories, secrets and adapter factory are configured and verified.
- Contract tests cover allowlisting, missing/invalid dispatchers, disabled-by-default behavior and absolute module paths.

## Dashboard and runtime reality check (repository inspection: 2026-11-25)

| Surface | What exists in the repository | Actual readiness |
|---|---|---|
| Public ecosystem home | Vite-rendered service directory and course catalogue in src/main.js using example JSON registries | Browser front-end foundation; no unified account, live service APIs or operational dashboard |
| Admin navigation | Permission-filtered module definitions in src/admin/navigation.js | Navigation configuration only; it does not provide the routed admin dashboard pages or server-side API enforcement |
| Employee / HR workspace | hr-workspace.html plus employee, payroll, attendance, onboarding and lifecycle foundations/previews | UI prototype and backend foundations; not connected to a production HR database or payroll provider |
| Finance dashboard | Finance control services, PostgreSQL repository facade and multiple HTML previews | Backend integration foundation; no production finance dashboard screen, route mount, live database or applied migrations |
| Merchant portal / e-shops | Storefront, onboarding, merchant workspace and finance HTML pages/previews | Browser prototypes and service contracts; merchant database, KYC, payment provider and payouts are not live |
| Website / store / portfolio builders | Separate builder pages, storage and asset-service foundations | Early browser experiences; production storage, publishing, domains, authentication and billing remain pending |
| Careers | Living-profile, vacancy and matching foundations plus preview | Recruitment workflow foundation; CV parsing provider, persistent candidate data and publication workflow need production integration |
| Other product dashboards | Product-specific scope and some previews/contracts | Do not assume a dashboard exists merely because a module appears in navigation or the service catalogue |

The repository package currently exposes Vite dev/build/preview and Node test scripts; it does not declare a production API server start command. Several gateway files are route declarations/contracts, not proof that routes are mounted. The preview directory is a collection of standalone illustrative HTML files, not a single deployed admin dashboard. The public Pory site remains the migration source until explicit acceptance.

## Phase 52 — Central ecosystem administrator workspace

- Added admin-dashboard.html as a Vite-served central control-centre page, with responsive layout, ecosystem delivery register, search/domain/status filters, readiness distribution and quick links.
- Added src/admin/dashboard-model.js to summarize the reviewed product inventory and derive permission-filtered navigation from the existing admin navigation definitions.
- Added src/admin/dashboard.js to render the dashboard and demonstration role navigation for CEO/Director, Finance Manager, HR Manager, Department Manager, Administrator and Employee.
- Added test/admin-dashboard.test.js for inventory count consistency, department-manager navigation visibility and filtering behavior.
- Added previews/admin-dashboard-preview.html as a standalone HTML preview copy.
- This is a repository-backed status snapshot, not live monitoring. Role presets are demonstration-only; production role grants must come from trusted server sessions. Dashboard module routes are navigation references, not proof those pages or APIs are mounted. No live revenue, customer, employee, payment or service-health metrics are fabricated.
- Tests have been authored but not executed. No deployment or production configuration was changed.


## Phase 53 — Administrator accounts and access workspace

- Added `admin-accounts.html` as a responsive account and access workspace with searchable/filterable sample directory, role catalogue, department list and security guardrails.
- Added `src/admin/access-control.js` with a permission catalogue, protected system-role definitions, demonstration account/departments, directory filters and role-change policy validation.
- Role-change validation blocks self-role changes, protects the last active super-administrator and routes protected-role assignment to a separate break-glass process. Ordinary changes are proposals requiring approval and audit.
- Added `test/admin-access-control.test.js` for filters, role boundaries and privilege-escalation safeguards; tests are authored but not executed.
- Added `previews/admin-accounts-preview.html` and `docs/ADMIN-ACCOUNTS-AND-ACCESS-WORKSPACE.md`.
- Important: all displayed accounts are sample records. No live identity provider/service, persistent account repository, session middleware, invitation, approval queue, audit persistence or route mount was found or added. Browser-supplied roles and permissions must never be trusted. The independent identity-service/database boundary remains intact.
- No production account was read or changed; no migration, deployment or production configuration was executed.


## Phase 54 — Products and services administration workspace

- Added `admin-products.html` as a responsive product control page, with registry-backed filtering by name/category/status/activation and visibility of feature flags, authentication requirement, integration mode and pricing configuration state.
- Added `src/admin/products-model.js` to calculate operational activation as registry status `available` AND the product feature flag enabled; lifecycle changes require trusted permission, a reason, approval, audit and expected-current-status validation. Reactivating retired products requires separate review.
- Added `previews/admin-products-preview.html`, `test/admin-products-model.test.js` and `docs/ADMIN-PRODUCTS-AND-SERVICES-WORKSPACE.md`.
- Repository inspection found 22 example registry products, all marked `planned`. Feature-flag defaults do not cover every registry entry; absent flags evaluate false in the product workspace. Pricing and quotas are not invented and remain marked not configured.
- Proposal controls are disabled. The page reads example JSON and build-time flags only. No production admin API, control-plane persistence, subscription source or route mount was added. No activation, billing, quota, payment, merchant payout, domain or integration setting was changed.
- Tests are authored but not executed. No build, deployment, migration or production configuration was run.

## Cross-cutting requirements that apply to every product
1. Separate product ownership and database boundaries; explicit API/event contracts.
2. Secure identity, server-side authorization, least privilege, tenant isolation and scoped admin access.
3. Audit trails for financial, HR, identity, merchant and administrative actions.
4. Data privacy, consent, retention, export/deletion, encryption and secure file handling.
5. Mobile responsiveness, accessibility, performance, localization and reliable error states.
6. Backups, disaster recovery, monitoring, alerting, incident response and support workflows.
7. Automated unit, integration, security and end-to-end tests; CI build and deployment gates.
8. Production database migrations, rollback plans, observability and reconciliation jobs.
9. Usage limits, billing entitlements and server-side enforcement for free/paid services.
10. Clear preview/demo versus production status, with no fake payment or approval success.

## HR and finance guardrails
- Team members can see who is paid, never salary amounts.
- Salary/compensation is visible only to authorized finance, HR, department managers within approved scope, CEO, directors and administrators as explicitly granted.
- Bank, national ID, tax PIN, credentials and private employee documents are never included in general directories.
- Careers vacancy publication requires approval. Employee exits may create a replacement requisition draft but never publish a vacancy automatically.
- Employee lifecycle events are delivered through durable outbox/reconciliation, not best-effort-only production messaging.
- Kenyan statutory payroll rules must be checked against current law before live calculations.

## Delivery status vocabulary
- Foundation: code/contracts/previews exist; not necessarily connected.
- Integration: persistent adapters and API wiring implemented.
- Verified: automated tests/build/security checks executed and passed.
- Production-ready: operations, monitoring, backups, recovery, support, compliance and acceptance completed.
- Live: explicitly deployed and accepted by the owner.

## Current continuation
Phase 52 adds the central administrator dashboard UI and repository-backed ecosystem status inventory, with demonstration-only role navigation; production authorization, live telemetry and individual routed admin screens remain pending. Phase 51 adds the PostgreSQL company-finance transactional facade and the dashboard/runtime inspection above. Phase 42 adds asset register and custody foundations. Phase 43 adds attendance, shift and leave-policy operation foundations. Phase 44 adds payroll preparation orchestration from approved attendance and leave, with an injected statutory calculator and approval gates. Phase 45 adds company finance control for company-owned income, expenditure, budgets, suppliers, approvals and settlement evidence. Phase 46 adds double-entry journal orchestration, immutable reversal entries and exact-match settlement reconciliation foundations. Phase 47 adds a proposed company-finance PostgreSQL schema and repository conformance contract covering chart of accounts, journals, budgets, suppliers, approvals, settlement evidence, bank statement lines, reconciliation matches, append-only audit and transactional outbox. The migration is not applied and adapters are not connected to a live pool. Phase 48 adds injected PostgreSQL transaction, journal, bank-statement, reconciliation, audit and outbox adapters plus a normalized statement import service and route declaration. Phase 49 adds additional finance repository coverage and configurable accounting-period controls, including a proposed database backstop against posting into closed periods. Phase 50 adds the accounting composition root for journal posting/reversal and settlement reconciliation, including transactionally persisted audit/outbox events. Phase 51 adds the company-finance transactional facade for company entries, budgets, suppliers, approvals and settlement evidence, with SQL department scoping for entry and budget reporting. Remaining work includes bank-format parser/scanner/storage, disposable PostgreSQL concurrency tests, accountant-approved chart, applied migrations after approval, authenticated route mounting, a real finance dashboard, injected production pool/authorization/KMS adapters and production verification. HR acceptance work remains outstanding for asset assignment atomicity, exit clearance, attendance correction and policy rules, verified Kenya statutory calculations, payroll persistence/reconciliation and live HR workspace wiring. This register must be updated as phases are completed; do not silently drop any domain above.


## Phase 55 — Organization and department administration workspace

- Added `admin-organization.html` as a responsive organization governance entry page and `previews/organization-admin-preview.html` as a standalone illustrative hierarchy and workflow preview.
- Added `src/admin/organization-model.js` for hierarchy construction, cycle/missing-parent detection, organization summary, department-scope checks and versioned approval/audit-gated change proposal validation.
- Added `test/organization-model.test.js` for hierarchy, cycle detection, scope and department-head validation.
- Reuse boundary: the existing workforce planning service already receives an injected `departmentRepository`; employee transfers remain HR lifecycle-owned; Careers owns requisitions and vacancy publication; Finance owns budgets and compensation. This phase does not create duplicate persistence or bypass those services.
- The workspace is not connected to a live department repository, authenticated route, identity provider or approval queue. Department/leadership figures in the preview are illustrative. Tests are authored but not run; no build, migration, deployment, employee transfer, budget update or vacancy publication was performed.
- Before production mounting, locate and contract-check the prior HR department-management and employee-assignment modules, then connect the trusted repository, lifecycle, workforce, Careers and finance adapters with version checks, approvals, audit and integration tests.


## Phase 56 — Workforce planning and Careers handoff workspace

- Reused `src/hr/workforce-planning.js` and its existing test contract rather than creating a duplicate workforce or vacancy service.
- Added `src/admin/workforce-model.js` for privacy-safe workforce summaries and department grouping; compensation and salary values are excluded.
- Added `admin-workforce.html`, `previews/workforce-planning-admin-preview.html`, `test/workforce-model.test.js` and `docs/ADMIN-WORKFORCE-PLANNING-WORKSPACE.md`.
- Linked workforce planning from the central administrator dashboard and organization workspace.
- Corrected the existing workforce budget period validator to accept valid `YYYY-MM` periods only (months 01–12).
- Vacancy lifecycle: approved position → staffing-gap analysis → idempotent Careers draft for an uncovered gap → separate HR approval → Careers-owned publication. Employee transfers remain HR lifecycle-owned.
- No live repository, authenticated route, Careers provider, employee transfer or vacancy publication was connected. Preview metrics are illustrative. Tests are authored but not run; no build, deployment or migration was performed.

 
## Phase 57 — Employee administration and reporting relationships

- Added `src/admin/employee-directory-model.js` with privacy-safe directory filtering, private-field stripping, reporting-line integrity checks, effective-dated manager-change validation and summary helpers.
- Added `admin-employees.html`, `previews/employee-administration-preview.html`, `test/employee-directory-model.test.js` and `docs/ADMIN-EMPLOYEE-ADMINISTRATION-WORKSPACE.md`.
- Linked employee administration from the central control centre and organization workspace.
- Reused the existing `src/hr/employee-operations.js` service boundary for scoped directory reads, employee creation, department transfers and employment-status changes; no duplicate employee repository or department schema was introduced.
- Reporting-line changes must reject self-reporting, cycles and inactive managers, and require trusted permission, reason, effective date and expected employee version. Acting appointments require explicit authority and an end date.
- Directory output excludes salary/compensation, bank details, national ID, tax PIN, personal email and credentials. Team payroll visibility remains paid-status only.
- The directory and sample hierarchy are illustrative; no live HR repository, authenticated route, approval queue, reporting-line mutation API or collaboration event consumer was connected. Tests are authored but not executed; no build, migration, deployment or real employee change was performed.


## Phase 58 — Employee lifecycle control workspace

- Reused the existing HR-owned services: `src/hr/employee-onboarding.js`, `src/hr/employee-exit.js`, `src/hr/employee-operations.js` and `src/hr/employee-lifecycle-relay.js`. Careers remains the source of accepted-offer handoffs; HR owns the employee record and lifecycle.
- Added `src/admin/employee-lifecycle-model.js` with privacy-safe onboarding/exit summaries, a worklist and lifecycle readiness aggregation.
- Added `admin-employee-lifecycle.html`, `previews/employee-lifecycle-control-preview.html`, `test/employee-lifecycle-model.test.js` and `docs/ADMIN-EMPLOYEE-LIFECYCLE-CONTROL.md`.
- Linked the lifecycle workspace from the central administrator dashboard.
- Covers accepted-hire handoff and HR approval, onboarding tasks/documents/equipment/account invitation, existing HR employee movements, exit approvals and clearance, final payroll/leave review, effective exit, retryable identity revocation and separate replacement requisition approval.
- No duplicate employee movement, onboarding, exit or asset service was created. Effective exit does not initiate payment; identity revocation remains retryable and replacement hiring is a separate Careers requisition.
- The workspace uses synthetic examples only. No live aggregate API, authenticated route, persistent read model, approval queue, reconciliation worker or event consumer was connected. Tests are authored but not executed; no build, deployment, migration, employee lifecycle action, payment or access revocation was performed.


## Phase 59 — Team operations and collaboration workspace

- Added `src/admin/team-operations-model.js` with privacy-safe work-item projections, filters, summary/readiness calculations and assignment validation.
- Added `admin-team-operations.html`, `previews/team-operations-preview.html`, `test/team-operations-model.test.js` and `docs/ADMIN-TEAM-OPERATIONS-WORKSPACE.md`.
- Added the workspace to central admin quick access and updated the permission-driven team navigation target.
- Reuses employee IDs and department scopes from HR; the existing employee lifecycle relay's collaboration consumer remains the intended joiner/transfer/leaver membership integration seam.
- Internal work management covers projects, tasks, owners/contributors, milestones, due dates, blockers, approvals, work reporting, manager summaries, audit and notification receipts.
- Community Hub remains a separate chat/community product; no messaging or employee identity database is duplicated. Team work excludes salary and private HR data.
- The current page uses synthetic tasks only. No project/task persistence, authenticated API, approval queue, calendar service, notification delivery, live collaboration consumer, Community Hub connector or HR connector was added. Tests are authored but not executed; no build, migration, deployment or real work assignment occurred.


## Phase 60 — Employee Self-Service Portal

- Reused the existing `src/hr/employee-self-service.js` service: verified-account-bound dashboard, leave request, own attendance and own payslips. Employees cannot supply another employee ID to access personal records.
- Added `src/hr/employee-portal-model.js`, `employee-dashboard.html`, `previews/employee-self-service-preview.html`, `test/employee-portal-model.test.js` and `docs/EMPLOYEE-SELF-SERVICE-PORTAL.md`.
- Added employee self-service quick access to the central administrator dashboard.
- Employee workspace scope includes personal employment summary, assigned work, leave, attendance, own payslips, onboarding, equipment/expense/profile requests, policies and development.
- The current HTML is a synthetic prototype and is not connected to live identity, HR, payroll, attendance, team work or notifications. Existing self-service methods are service foundations; API routes and runtime composition remain pending.
- No employee profile mutation, expense claims, equipment request workflow, unified request centre, live leave submission, payslip download, calendar or notification integration was added. Tests are authored but not executed; no build, migration, deployment or real employee data was changed.


## Phase 61 — Careers candidate self-service workspace

- Added `src/careers/candidate-workspace-model.js` for candidate profile completeness, required-section readiness, safe candidate-facing application/match projections and patch validation.
- Added `candidate-workspace.html` and `previews/candidate-workspace-preview.html` for the living candidate profile, CV workflow, vacancy match explanations, application tracking and privacy controls.
- Added `test/candidate-workspace-model.test.js` and `docs/CAREERS-CANDIDATE-WORKSPACE.md`.
- Reuses the existing Careers candidate-profile AI and recruitment services; no duplicate candidate repository or HR data store was created.
- Candidate sections include personal details, education, professional summary, experience, skills, certifications, languages, portfolio/achievements and optional hobbies. Hobbies do not affect eligibility.
- The page is a sample prototype with in-memory state. It is not connected to authenticated identity, profile persistence, CV upload, AI extraction, vacancy matching or application APIs. Backend CV extraction still requires consent, private ownership, malware scan and candidate confirmation.
- Tests are authored but not executed. No build, deployment, migration, live candidate update, CV upload, application or hiring decision was performed.


## Render free preview deployment preparation

- Added `docs/RENDER-FREE-PREVIEW-DEPLOYMENT.md` with the free Static Site configuration for the ecosystem repository.
- Updated `vite.config.js` to include `admin-dashboard.html` and `candidate-workspace.html` in the multi-page production build.
- Intended Render settings: repository `barkalmo123/barkalmo-ecosystem`, branch `main`, build `npm install --no-audit --no-fund && npm run build`, publish directory `dist`, auto-deploy enabled.
- Render service creation was attempted but rejected because Render reported the private GitHub repository as invalid or unfetchable. No service was created and no deployment started. The user must connect/authorize the GitHub owner/repository under Render Account Settings → Account Security → Git Deployment Credentials before retrying.
- Static Site has no compute-plan charge, but uses included workspace bandwidth and build-pipeline minutes. Candidate and admin pages remain front-end previews only, not live authenticated applications.


## Phase 62 — Careers candidate workspace integration boundary

- Added `src/careers/candidate-workspace-service.js` to compose the existing Careers candidate profile AI service and recruitment service without introducing another candidate store.
- Workspace projection combines the candidate-owned profile, explicitly applicant-scoped application records and published public vacancies only.
- Profile edits delegate to the existing optimistic-version profile service; application submission and withdrawal delegate to recruitment authorization, vacancy, duplicate and ownership checks.
- Candidate match assessments delegate to the existing explainable matcher; hobbies remain excluded and percentages remain advisory.
- Added `test/candidate-workspace-service.test.js`, integration contract documentation and a standalone HTML preview.
- The composition requires an applicant-scoped application reader and fails closed when it is missing. No unscoped candidate application query is accepted.
- This is a service composition contract, not a mounted API: production identity/session middleware, CSRF, applicant-scoped database adapter, private CV storage/scanning, AI provider, notifications and route mounts remain pending. Tests were authored but not executed.

## Deployment status — deferred by user (2026-11-25)

- Render free preview deployment is intentionally paused until the user requests resumption.
- The earlier Render create-service attempts failed before provisioning; no Render service or deploy exists to stop.
- No Render resource creation, deploy, paid upgrade, billing method or DNS change is authorized in this phase.


## Consolidated implementation programme — active

The user has requested that the remaining work from Phase 63 onward be delivered as coordinated, substantial implementation batches rather than pausing for approval after every small phase. Continue to reuse existing domain services, keep independent projects and data ownership boundaries, and prepare database adapters/migrations for final integration after the full database transfer. This does not authorize production deployment, billing, DNS changes, destructive migrations or live payment operations.

### Phase 63 — Careers candidate HTTP API and security boundary

- Added `src/careers/candidate-http-api.js`, a framework-neutral handler for candidate workspace/profile, profile updates, vacancy listing, match assessments, application submission/withdrawal and consent-based CV import/confirmation.
- Access token verification is injected; actor identity is derived only from the verified token subject. Mutations require an injected CSRF/origin verifier. Client-supplied roles/account IDs are not trusted.
- Added request size limits, input checks, safe error envelopes and tests for authentication, CSRF, actor scoping, profile versioning, applications and CV consent.
- Added API security/mounting documentation and an HTML preview.
- This handler is not mounted in a live server. It requires production identity verification, origin/CSRF policy, applicant-scoped database adapters, private file storage/scanning, rate limiting, monitoring and server deployment. Tests were authored but not executed.

### Consolidated delivery rule

For remaining work, group related modules into coherent implementation batches and include service logic, API contracts, role/security rules, repository interfaces, migrations/schema proposals, tests, documentation and preview where applicable. Do not mark a feature production-ready until its tests are executed and external integrations are verified. Database connection and real-data validation remain scheduled after the full database transfer.


### Phase 63 extension — Careers administration API

- Added `src/careers/admin-http-api.js` for recruiter-scoped application listing, AI vacancy draft generation/edit/approval, application stage changes, interviews, assessments, offers, offer approval and verified HR hire handoff.
- Domain services remain the authorization authority. Vacancy publication continues to require an approved workforce requisition; AI drafts are not auto-published; hire handoff requires accepted offer verification.
- Added administrative API tests, contract documentation and standalone preview.
- Handler is not mounted; trusted identity, CSRF/origin enforcement, persistent repositories, monitoring and deployment remain integration dependencies. Tests are authored but not executed.


## Consolidated implementation — workforce planning API

- Added `src/hr/workforce-planning-http.js`, a Fetch-standard gateway dispatch adapter for position establishment, versioned position updates, vacancy-gap analysis, workforce budgets, requisition draft suggestions and HR requisition approvals.
- Added protected route declarations in `src/gateway/workforce-planning-routes.js`. Reads and writes use separate gateway capabilities; domain-level permission checks remain authoritative for requisition approval and budget compensation visibility.
- Added tests covering identity, department filter forwarding, write validation, versioned updates, budgets, requisition separation, route matching and route policy validation. Tests are authored but not executed.
- Added `docs/WORKFORCE-PLANNING-API.md` and `previews/workforce-planning-api-preview.html`.
- Integration remains incomplete: the central gateway composition must include these route declarations and dispatch adapter; production repositories, Careers adapter credentials, database transfer and end-to-end verification are pending. No Render deployment was started.


## Consolidated implementation — employee operations and payroll workflow API

- Added `src/hr/employee-operations-http.js` for scoped employee directory, employee creation, department transfer, employment status changes, payroll draft preparation/review/submission, Careers vacancy synchronization and team work-item creation.
- Added `src/gateway/employee-operations-routes.js` with protected HR route declarations. Payroll uses one gateway route with fine-grained prepare/review/submit authorization enforced by the payroll domain service.
- Payroll preparation is delegated to `createPayrollPreparation`, which uses effective compensation, approved attendance, reconciled leave and an injected statutory calculator. The new HTTP surface deliberately does not expose arbitrary gross/deduction entry or initiate bank/mobile-money transfers.
- Employee directory delegates trusted department scope and uses the domain safe projection; payment status and salary amounts remain separate services with different authorization rules.
- Added `test/employee-operations-http.test.js`, `docs/HR-EMPLOYEE-PAYROLL-API.md` and `previews/hr-employee-payroll-api-preview.html`.
- Integration remains pending: central gateway composition, durable HR/payroll repositories, trusted statutory calculator, audit, scope resolver, Careers/collaboration adapters, database transfer and end-to-end verification. Tests are authored but not executed. Render remains deferred.


## Consolidated implementation — company finance gateway

- Added `src/finance/company-finance-http.js`, a Fetch-standard HTTP dispatcher for company entries, settlement evidence, merchant liability evidence, budgets, supplier registration, approval requests/decisions and scoped dashboard reads.
- Added `src/gateway/company-finance-gateway-routes.js` with authenticated gateway route declarations and coarse finance capabilities. Fine-grained authorization, scope and segregation-of-duties checks remain in `createCompanyFinanceControl`.
- Dispatcher derives the actor exclusively from verified gateway identity, rejects extra body fields and does not accept client-supplied actor metadata. Merchant liabilities remain a separate non-revenue operation.
- Added `test/company-finance-http.test.js`, `docs/COMPANY-FINANCE-GATEWAY-API.md` and `previews/company-finance-gateway-preview.html`.
- Pending: central gateway composition, PostgreSQL connection, migrations 007/008 review/application, KMS encryption, production identity/authorization/scope adapters, test execution and integration acceptance. No payments were initiated and Render remains deferred.


## Consolidated implementation — central ecosystem gateway composition

- Added `src/gateway/ecosystem-routes.js` to combine the current HR employee/payroll workflow, workforce planning, payroll visibility and company-finance route declarations into one validated registry.
- Added deterministic collision checks for duplicate route IDs and overlapping path-prefix/method pairs.
- Added `src/gateway/ecosystem-gateway.js` as a composition factory around the existing Fetch-standard security pipeline. It requires injected token authentication, capability authorization, rate limiting and server-configured product dispatchers.
- Added a fixed route-ID-to-adapter map. Missing adapters fail closed with 503; unknown route IDs cannot select a product adapter. HR operations, workforce planning, payroll visibility and finance remain separate injected services and database boundaries.
- Added `test/ecosystem-gateway.test.js`, `docs/CENTRAL-ECOSYSTEM-GATEWAY.md` and `previews/central-ecosystem-gateway-preview.html`.
- Careers candidate and recruiter handlers are intentionally not included yet because their existing request/response contract and `/api` paths differ from the gateway's Fetch `Request`/`Response` contract and `/v1` route namespace. An explicit bridge and route declarations are required before integration.
- This is a reusable composition factory, not a mounted server. Production identity, authorization, rate limiting, audit, DB adapters, Careers bridge and end-to-end acceptance remain pending. Tests are authored but not executed. Render deployment remains deferred; no deployment, billing, DNS or payment operation occurred.


## Careers central gateway bridge — candidate and recruiter APIs

- Added `src/gateway/careers-routes.js` with protected candidate and recruiter namespace route groups.
- Added `src/careers/gateway-dispatch.js`, an explicit Fetch-standard adapter that receives verified gateway identity and invokes Careers-owned candidate/profile/recruitment and recruiter domain services. It does not re-authenticate with a stripped bearer token or trust caller-supplied actor fields.
- Candidate profile, living workspace, vacancy discovery, vacancy matching, applications, withdrawal and consent-based CV import/confirmation are routed through the candidate adapter.
- Recruiter application review, vacancy draft generation/edit/approval, interviews, assessments, offers and hire handoff are routed through the recruiter adapter. The gateway requires a recruiter-access capability; domain services remain responsible for granular authorization.
- Mutating requests fail closed unless the injected CSRF/origin verifier accepts them. Candidate identity and recruiter identity are derived from the gateway's verified subject.
- Added `test/careers-gateway-dispatch.test.js`. Tests are authored but not executed.
- Careers is now included in the central route registry through two namespace route groups to avoid ambiguous prefix collisions. The adapter is not yet wired to production database-backed services, and the gateway is still not mounted in a live server. CV private-storage scanning, malware checks and parser/AI adapters remain dependent on their existing service implementations.
- Render deployment remains deferred; no billing or deployment action was taken.

## Cross-product integration checkpoint — 25 November 2026
- Careers-to-HR accepted-hire event boundary authored at `src/integrations/careers-hr-handoff.js`. It validates a versioned accepted-offer event, requires the event gateway to authenticate the Careers producer, uses a durable idempotency adapter contract, and asks HR to create its own onboarding case. Candidate CV contents, hobbies and recruitment scoring are not copied into HR.
- Contract tests, integration documentation and an HTML preview added. Tests are authored but not executed. Event transport, durable idempotency, HR onboarding adapter, audit/retry worker and live mounting remain pending. This is not yet an operational end-to-end hire workflow.
- Central gateway and Careers dispatch composition remain code-level foundations; server mounting, trusted identity/capability adapters, production repositories and live integration verification are still outstanding. Render deployment remains deferred by user instruction.

## Phase 64 — Permission-scoped operational dashboard data API

- Added `src/admin/operational-dashboard-service.js` as a read-only aggregator for ecosystem, people, Careers, company finance and operations health/count summaries. Every product source is injected independently; missing sources report unavailable and failed sources report degraded rather than fabricating metrics.
- Added trusted authorization and department-scope requirements. Department IDs are derived from the server-side scope resolver, never from browser query parameters.
- The output uses an explicit count allowlist. It can report paid/unpaid employee headcounts but excludes salary totals, compensation amounts, bank details, candidate personal data and merchant balances.
- Added `src/admin/operational-dashboard-http.js`, `src/gateway/admin-dashboard-routes.js`, tests, API documentation and a standalone preview.
- Registered the dashboard snapshot endpoint in `src/gateway/ecosystem-routes.js` under `admin:dashboard:read` and the fixed `adminDashboard` dispatcher key.
- This is a data/API foundation, not a live dashboard: no source adapters are configured, the gateway is not mounted in a server, and the browser dashboard does not yet fetch this endpoint. Tests are authored but not executed. No production data is displayed or changed.

## Phase 65 — Administrator dashboard live-data client wiring

- Updated `admin-dashboard.html` to remove the demonstration role selector and add an authenticated operational snapshot panel with refresh and session/access states.
- Updated `src/admin/dashboard.js` to fetch `GET /v1/admin/dashboard/snapshot` using same-origin credentials and no-store caching. It renders returned product section health/counts, distinguishes sign-in/access failures from unavailable data, and uses DOM text nodes for dynamic values.
- Repository readiness inventory remains explicitly separate from live operational data. No local/demo role grants are used to imply production permissions.
- This is browser-client wiring only. The endpoint still requires the host server to mount the gateway and configure trusted identity, authorization, department scope and product source adapters. Until those are connected, the dashboard correctly displays a sign-in or unavailable state. Tests/build have not been executed in this environment.

## Phase 66 — Server-derived administrator workspace permissions

- Added `src/admin/admin-workspace-service.js`: navigation is derived from an injected authoritative access-grant resolver, filtered against the known capability catalogue. No client role labels or browser-supplied grants are accepted.
- Added `src/admin/admin-workspace-http.js` and `src/gateway/admin-workspace-routes.js`: authenticated `GET /v1/admin/workspace/bootstrap`, requiring `admin:dashboard:read`; rejects query parameters and uses the verified gateway subject.
- Registered the route and fixed dispatcher key `adminWorkspace` in the central gateway.
- Updated `src/admin/dashboard.js` to load module navigation from the server bootstrap endpoint through the host secure token provider. Default state is no assigned modules; every destination API must still enforce its own authorization and scope.
- Added `test/admin-workspace.test.js` and `docs/ADMIN-WORKSPACE-PERMISSIONS.md`.
- Production identity/access resolver, host server mounting, dispatcher composition, secure token provider and live grants remain unconfigured. Tests are authored but not executed.

## Phase 67 — Role and permission management workspace

- Added transactional domain contract `src/admin/role-permission-service.js` for role creation, versioned updates, role assignment, assignment revocation and department-scoped listing.
- Capability selection is allowlisted from the administrator module catalogue. The repository policy must verify that the actor is allowed to delegate every requested capability; `admin:permissions:manage` alone is not treated as blanket grant authority.
- Global and department-scoped roles are distinguished. Department managers cannot create global roles or modify assignments outside their trusted department scope. Self-assignment is blocked; system roles are immutable.
- Every mutation requires a reason and writes an audit event in the same transaction. Protected-access hooks are required to prevent last-administrator lockout.
- Added HTTP dispatcher and central route `/v1/admin/access/*`, mapped to `adminRolePermissions`.
- Added browser workspace `admin-permissions.html` and `src/admin/permissions.js` for role creation, capability selection, assignment, listing and revocation. Added the page to Vite build inputs.
- Added `test/role-permission-service.test.js` and `docs/ADMIN-ROLE-PERMISSION-MANAGEMENT.md`.
- Still requires the production identity/department resolvers, serializable access repository, audit persistence, capability delegation policy, protected-principal checks, host dispatcher composition and secure token provider. No migration applied; tests/build not executed. No Render deployment.

## Phase 68 — Shared identity account administration

- Added `src/identity/account-administration-service.js` and HTTP adapter for account directory, invitation queueing, account status changes, verified external identity linking/unlinking and bounded account security history.
- Added gateway route `/v1/admin/accounts/*` mapped to `adminAccountAdministration`. Gateway admission requires account-read capability; the service separately requires `admin:accounts:manage` for mutations.
- Account listing returns an explicit safe projection. Actor identity is taken only from the verified gateway subject.
- Invitations use a transactional outbox contract; the identity adapter must generate and hash a high-entropy, one-time token, enforce expiry and deliver it asynchronously. No invitation secret is returned.
- Email matching is not used for external identity auto-linking. One-time, account-bound provider assertions are verified and consumed server-side; identity uniqueness and account recovery policy are required.
- Suspension revokes sessions; protected-account policy and audit are mandatory. Identity data remains separate from all product databases.
- Added `admin-accounts.html`, `src/admin/accounts.js`, Vite build entry, role capability option, test suite and `docs/IDENTITY-ACCOUNT-ADMINISTRATION.md`.
- Requires production identity repository, trusted capability resolver, provider verification, invitation worker, session revocation, audit persistence and gateway dispatcher composition. No migration/provider setup; tests/build not executed; no Render deployment.


## Phase 69 — Central Audit Trail & Security Operations Centre

- Confirmed the new Supabase organization **Barkalmo ecosystem** and connected healthy project **Barkalmo123** (`vlmcfymcwzgzwwoedeoo`, `eu-west-1`). The project was initially empty.
- Added and applied `supabase/migrations/20261125183700_central_audit_security.sql`. It creates private producer registry, append-only event storage and a serialized SHA-256 hash chain. RLS is enabled and client roles have no schema/table grants.
- Added `src/audit/audit-security-service.js`, `src/audit/postgres-audit-repository.js`, `src/audit/audit-security-http.js` and `src/gateway/audit-security-routes.js`.
- Added signed producer intake, idempotency handling, pseudonymous actor/target references, metadata allowlists, sensitive-field rejection, paginated reads, department-scope filtering and restricted high-risk security overview.
- Registered routes in the central gateway and added `admin:security:read` to the administrator capability catalogue. Added the audit/security workspace page and browser client.
- Added privacy/authorization tests and implementation documentation. Tests have been authored but not executed.
- The Supabase schema is live and verified; producer registrations, signing/replay verification, backend-only database pool, host gateway mounting, product emitters/outboxes, alert delivery and end-to-end tests remain pending. No database credentials are exposed to the browser.
- Render account connection is visible as **Barkalmo ecosystem**; workspace `Moses's workspace` is currently empty. Deployment remains deferred by user instruction.

## Phase 70 — Supabase database connection and Node backend host

- Verified Supabase project **Barkalmo123** (`vlmcfymcwzgzwwoedeoo`), PostgreSQL 17.12, healthy, in the Barkalmo ecosystem organization.
- Verified Render account/workspace **Barkalmo ecosystem / Moses's workspace**. The workspace has no services or Render Postgres instances. No deployment was started; deployment remains deferred.
- Added a Node.js 22 HTTP server host, health/readiness endpoints, TLS-verified `pg` pool configuration with a small connection cap, central audit runtime composition and a fail-closed trusted adapter contract.
- Added HMAC-SHA256 product producer verification against the private producer registry, exact raw-body signing, five-minute timestamp validation, key-version lookup and secret-manager injection.
- Added `.env.example` private variable placeholders, connection instructions, tests for pool config, HMAC verification and adapter contracts, plus a GitHub Actions test/build workflow.
- Added `pg` 8.16.3 as a pinned dependency. A committed lockfile is not yet present; CI installs from package metadata until lockfile generation is completed.
- Production identity token verification, role/capability and department resolvers, distributed rate limiting, actual product dispatch adapters, producer registrations, private Render secrets and runtime deployment remain outstanding. The server deliberately fails closed without these adapters.

- Verification note: focused platform tests and Vite build passed on commit `8bb3f427935dd22ace94cd0518e091f8f6216510`. Full repository run discovered 456 tests: 416 passed and 40 failed across existing product modules, including a Node 22 JSON-module import issue. Full-suite stabilization remains a release gate; see `docs/QUALITY-VERIFICATION-BASELINE.md`.

## Phase 71 — Central identity verification and role-based access control

- Applied Supabase migration `20261125161636_access_control_foundation` to project `vlmcfymcwzgzwwoedeoo`. It creates private `access_private` capability, role, role-capability, account-assignment and rate-limit tables; seeds 44 capabilities and a system-managed `super-admin` role.
- Added dedicated least-privilege database role `barkalmo_backend` (`NOLOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`) with explicit private-schema grants and RLS policies. Anonymous and authenticated browser roles have no access. The backend role still needs a password and LOGIN enabled before any runtime connection.
- Added restricted `access_private.account_exists(uuid)` function; backend can verify an Auth subject without reading email or profile fields.
- Added server-side Supabase Auth token verification, PostgreSQL access/capability/department resolver, persistent rate limiting, role administration service and HTTP dispatcher. Registered role API through the central gateway.
- Role management now enforces department scope, least-privilege grants, hidden root/global capabilities, target account existence, no self-assignment or self-revocation, mandatory reasons hashed at rest, transactional audit events and last-super-admin protection.
- Added one-time, transactionally locked super-admin bootstrap through `BARKALMO_BOOTSTRAP_ADMIN_SUBJECT`. No account has been assigned super-admin yet; the subject must be set privately only after the first Supabase Auth user exists.
- Added focused tests for RBAC, API boundary, Supabase Auth verification and bootstrap. Render remains empty and deployment is still deferred. See `docs/CENTRAL-ACCESS-CONTROL-RBAC.md`.

- Added and applied database-enforced RBAC guards (`20261125162322_access_control_database_guards` and `20261125162329_fix_system_role_guard_return`): department assignments must match the role's department; global roles cannot carry a department; the system-managed super-admin role and its capability set cannot be edited. Verified the `barkalmo_backend` role is `NOLOGIN`, `NOSUPERUSER`, and `NOBYPASSRLS`. Supabase advisor continues to report only the separate pre-existing `public.rls_auto_enable()` warning.

- Applied migration `20261125162736_access_control_account_and_root_guards`: role assignments are checked against existing Supabase Auth subjects at database level, and a transaction-serialized trigger prevents revoking the final active super-admin even under concurrent updates. Verified all access/audit tables have RLS enabled; only the unrelated public `rls_auto_enable()` SECURITY DEFINER warning remains.

- Added a real browser sign-in flow (`login.html`) using pinned Supabase JS 2.119.2, PKCE and `sessionStorage` (not `localStorage`). The existing administrator dashboard, accounts, audit and permissions clients now initialize `window.barkalmoAuth` before API requests. Password and existing-account magic-link sign-in are supported; self-registration is disabled. Supabase Auth email provider and `/login.html` redirect allowlist still require configuration.
- Expanded the role editor's visible capability list to all 42 assignable capabilities in the database catalogue; the two root/global authority capabilities remain intentionally hidden and non-delegable.

- Wired the central administrator workspace bootstrap and operational dashboard APIs into the built-in Supabase/RBAC adapter. Navigation now derives from verified capabilities and department scope. The dashboard deliberately returns unavailable states for HR, Careers, finance and operations until their source adapters are connected; no operational counts are fabricated. Added workspace tests.

- Tightened administrator navigation to show only the connected overview, role management and audit/security pages. Removed broken placeholder admin links; product interfaces with incomplete adapters are labelled as previews/adapter-pending in quick access rather than represented as live modules.

- Re-verified the newly connected Render account (link `Barkalmo ecosystem`) and its actual workspace `Moses's workspace` (`tea-dc3ffjmtlv9c73c70t40`). It currently has zero services and zero Render Postgres instances. An older workspace ID belongs to a different Render account and is not used. No deployment was started.


## Phase 72 — Careers-to-HR onboarding contract alignment

- Added `src/integrations/hr-onboarding-adapter.js` to bridge the Careers event consumer contract into the existing HR `receiveAcceptedHire` service.
- The adapter passes only the source handoff reference; HR independently re-queries Careers through its trusted verification client and validates accepted offer, candidate/application identity, vacancy position, department and pending handoff before creating its onboarding case.
- Fixed strict ISO start-date validation in `src/integrations/careers-hr-handoff.js`.
- Added adapter tests and malformed-date rejection coverage; updated integration documentation and preview.
- Careers and HR databases remain separate. No candidate CV, hobbies, match scores or assessment notes are copied into HR.
- Tests are authored but not executed in this environment. The event gateway/worker, durable idempotency store, production service actor, trusted Careers verification client, HR persistence and retry/dead-letter handling remain to be composed and configured. No Render deployment.


## Phase 73 — Administrator dashboard route and permission binding

- Rebuilt `src/admin/navigation.js` so the administrator module catalogue is derived from the central `ecosystemRoutes` registry; modules without registered authenticated route IDs are excluded.
- Navigation now maps actual administrator/HR/finance HTML pages to API base paths and route IDs, including employee administration, departments, workforce, payroll payment status, restricted compensation, company finance, roles, audit and security.
- Aligned illustrative role capability presets with the exact registered gateway capabilities. Finance manager does not receive HR compensation; department manager receives scoped employee/workforce/payment-status navigation only.
- The workspace bootstrap still derives permissions from trusted `resolveAccess` using the verified gateway identity. Browser-provided role/permission claims are not accepted.
- Dashboard links expose route metadata for traceability; the gateway and product services remain responsible for authorization on every API request.
- Added route-backed navigation, role separation and compensation visibility tests; updated workspace bootstrap tests, dashboard script, preview and `docs/ADMIN-DASHBOARD-ROUTE-BINDING.md`.
- Tests are authored but not executed. The gateway remains a composition factory and live access resolver, product adapters, page/API wiring, database persistence and deployment remain outstanding.

## Phase 74 — Account-administration gateway privilege separation

- Split `/v1/admin/accounts/*` into two non-overlapping method groups in the central gateway: `GET` directory/security-history reads require `admin:accounts:read`; `POST`, `PATCH` and `DELETE` account mutations require `admin:accounts:manage`.
- Both route IDs map to the same identity-owned dispatcher, which independently rejects methods assigned to the other route group. The identity domain service continues to re-check read/manage capabilities using the trusted access resolver.
- Added the account-administration page to server-derived administrator navigation. The module is visible to account readers, while its mutation capability is separately advertised for action-level controls. The secondary capability is included in the allowlisted role capability catalogue.
- Updated the illustrative CEO/Director capability preset; administrator/read-only roles do not gain account mutation authority by default.
- Added route-registry, navigation, workspace-bootstrap and HTTP dispatcher tests, and updated `docs/IDENTITY-ACCOUNT-ADMINISTRATION.md`.
- Tests have been authored but not executed in this environment. The route split does not itself provision the identity database, invitation delivery worker, provider assertion verifier or live account UI. Render auto-deploys `main`; deployment success must still be checked separately from functional acceptance.


## Phase 75 — Gateway adapter coverage and API readiness

- Added `getEcosystemDispatcherCoverage` to compare every registered route with its fixed server-side dispatcher and detect missing adapters or stale route mappings.
- Added a minimal platform readiness report. `/health/live` remains a process-liveness check; `/health/ready` now requires both central database readiness and complete gateway dispatcher coverage.
- An incomplete gateway returns HTTP 503 from readiness with a non-sensitive configured/missing route count. Detailed missing route IDs are retained in server logs rather than exposed publicly.
- Added tests for incomplete/complete dispatcher coverage and readiness fail-closed behavior. Added `docs/GATEWAY-ADAPTER-READINESS.md`.
- This deliberately makes the distinction visible: Render may show the API service as live while the platform is not ready for all API traffic. Missing product adapters are not replaced with success stubs. Product data stores remain independent.
- Tests have been authored but not executed. The readiness check validates adapter presence, not the correctness of product database connections, policies or end-to-end workflows.


## Phase 76 — Open public registration and shared account continuity

- Updated the single /account.html portal to offer public customer and business-client registration alongside password and existing-account magic-link sign-in.
- Added a Supabase browser signUp bridge using PKCE/session storage and the configured /login.html confirmation redirect. The signup form validates password confirmation and minimum length, captures a display name and a descriptive customer/business-client category, and handles both immediate-session and email-confirmation outcomes.
- Public registration cannot choose or receive staff, HR, finance, management, authority or administrator permissions. account_type is user metadata only and must never be used as an authorization source.
- Defined the required continuity behavior: staff/authority invitations target an existing account and add an approved role to that identity; they do not require a second account. The current pending-account invitation repository still needs a database/service extension for existing active self-registered accounts and audited role assignment. This remains a release gate, not a completed live workflow.
- Added browser-auth bridge tests. Supabase email signups, sender configuration and redirect allowlisting still require provider configuration. Render deployment and live signup verification are separate from code commit/CI.


## Phase 77 — Existing-account staff and authority invitations

- Added a Supabase Auth-to-central-identity projection trigger and backfill for existing accounts. Unverified users remain pending; verified users become active.
- Added a privileged role-invitation operation for existing active accounts. It validates the account, target role and department scope, queues an encrypted one-time invitation, and records an audit event.
- Invitation acceptance now executes in a database function: verifies the pending token and matching verified email, attaches the role assignment to the existing account, marks the invitation accepted and retains the same identity ID.
- System-managed roles cannot be assigned through this workflow. Public account metadata remains non-authoritative.
- Added tests for successful existing-account invitation and refusal of missing/inactive accounts or non-assignable roles. The migration has since been applied and verified on the Barkalmo ecosystem Supabase project; API adapter/deployment and email-delivery configuration remain release gates.


## Phase 78 — Least-privilege public registration and workspace handover

- Applied Supabase migrations `20261126200000_public_identity_projection_and_role_invitations.sql` and `20261126210000_public_customer_workspace_default.sql` to the Barkalmo ecosystem Supabase project **Barkalmo123** (`vlmcfymcwzgzwwoedeoo`, `eu-west-1`). Both appear in the remote migration history.
- Installed the Auth-user projection trigger and existing-account role-invitation database function. Verified the invitation role columns, role foreign key, role assignment schema and trigger definition.
- New public Auth identities receive the baseline `customer` role only if no active role exists. Public `account_type` metadata is never used to grant permissions; the two existing super-admin assignments remain unchanged.
- The workspace home API is capability-derived: a single workspace is opened directly, multiple workspaces are shown as a selector, and an account with no approved grant receives a safe unassigned state. Added tests for customer routing and forged metadata not granting privileged workspaces.
- Supabase security advisor currently reports leaked-password protection disabled (recommended to enable). The workspace-home service still labels several product dashboards preview/verification-pending/setup-pending; these are not production-ready merely because role routing exists.
- Remaining release gates: Supabase Auth email signups/confirmation sender and redirect allowlist, production API adapter composition/private DB credentials, invitation outbox delivery, Render deploy verification, and end-to-end tests for signup, role invitation acceptance and post-invitation workspace routing.


## Phase 79 — Complete Supabase Auth identity binding

- Applied migration `20261126220000_supabase_auth_external_identity_projection.sql` to Barkalmo Ecosystem Supabase project `vlmcfymcwzgzwwoedeoo` (region `eu-west-1`). The Auth trigger now upserts the central account and creates an immutable `supabase-auth` external identity by Auth subject UUID. Existing Auth users are backfilled idempotently.
- Verified 2 existing Auth users, 2 central accounts and 2 active Supabase Auth identity links. Existing root administrator role assignments remain unchanged. The two current accounts already have super-admin grants, so the public-customer backfill correctly did not downgrade or add customer roles to them.
- This closes the gateway active-identity gap that would otherwise block public Auth users even after successful Supabase sign-in. New public identities are linked by subject, then receive customer access only if they have no active role.
- Render API deployment is automatic and was building when this phase began. End-to-end registration still requires Supabase Auth email signup/confirmation settings and frontend environment values. Role invitation email delivery still requires a running outbox worker with Resend credentials.


## Phase 82 — API runtime and identity release-gate verification (2026-11-26)

- Render API commit `1e7c2fec3255d8abe3c49883210365b5035c2816` is confirmed `live`. Application logs confirm the in-process invitation delivery loop is enabled with a 30-second interval; the earlier malformed encryption-key error is resolved in the latest running instance.
- Supabase migration history confirms Phases 77–79. Read-only checks report 2 Auth users, 2 central accounts, 2 immutable Auth identity links, 0 pending role invitations and 0 outbox rows. Existing administrator roles remain intact.
- This verifies API deployment and worker startup only. No invitation email has yet been sent, no test recipient journey has completed, and the validity of the Resend sender/key has not been proven by a live delivery.
- The API's readiness calculation requires every registered gateway route to have a configured dispatcher. Product adapters are deliberately disabled unless supplied; do not equate API liveness with gateway readiness. Product-specific databases and adapter modules remain separate from the central identity database.
- Supabase Security Advisor still flags leaked-password protection as disabled. Enable this in Supabase Auth password security settings. Public signup/confirmation settings, redirect allowlist, frontend-to-API configuration and end-to-end account journeys remain explicit release gates.


## Phase 83A — Independent product adapter module composition (2026-11-26)

- Updated `src/platform/product-adapter-contract.js` to support a JSON array of independently deployed absolute module paths through `BARKALMO_PRODUCT_ADAPTER_MODULES`. Each module exports `createProductAdapters({env,platform})` and connects only to its own approved product data store.
- Preserved backwards compatibility with the single `BARKALMO_PRODUCT_ADAPTER_MODULE` setting. The two configuration styles cannot be mixed.
- The loader validates every module's dispatcher allowlist, rejects duplicate dispatcher ownership, rejects relative paths and malformed/empty module lists, and freezes the merged dispatcher registry.
- Added tests for independent HR/Careers module composition, duplicate ownership, malformed configuration and legacy configuration compatibility.
- This is a code-level integration improvement; no product database URL, adapter module, payroll persistence or Careers service has been fabricated or activated. Configure only product modules whose separate database and authorization contracts have been verified.


## Phase 83B — HR employee lifecycle API hardening (2026-11-26)

- Restricted the HR employee-create API to an explicit allowlist of non-sensitive employment fields; client payloads cannot set employment status, salary data, account identity links or Careers handoff IDs. Verified hire-to-employee identity linking stays in the HR onboarding handoff workflow.
- Validated employment type and date input; newly created employee records always enter `onboarding`.
- Required optimistic `expectedVersion` on employment-status changes and return explicit HTTP 409 version conflicts for stale lifecycle and department-transfer writes.
- Added and registered HR domain tests for field allowlisting, identity-link rejection, dates/employment types, version checks, stale writes and safe directory projections.
- No HR database migration was applied and no HR adapter was activated. The HR product database remains separate and must be provisioned/configured before live HR routes are enabled.


## Phase 83C — Verified HR accepted-hire input controls (2026-11-26)

- Hardened HR approval of accepted Careers offers: only approved employment fields are accepted, with strict employment-type, calendar-date and field-length validation. Caller-supplied account identity and compensation fields are rejected.
- HR verifies any reporting manager is already an active employee before creating the new hire record.
- Added onboarding safeguards to the platform CI suite. The handoff remains verified by re-reading the authoritative accepted offer from Careers.
- No HR product database was provisioned or migrated and no HR dispatcher was activated in Render.


## Phase 84A — HR onboarding persistence foundation (2026-11-26)

- Added separate-HR-database migration `012_hr_onboarding_persistence.sql` for onboarding cases, task state, private document references and equipment allocation/return custody.
- Added a PostgreSQL onboarding repository implementing the service contract, including unique handoff references and optimistic version checks on case/task updates.
- Added repository tests to the platform verification suite.
- This migration is not applied. HR onboarding is not mounted as a live gateway product until the separate HR database, migration, Careers verification, identity invitation, private document storage and asset adapters are configured and tested.


## Phase 84B — Department-scoped HR onboarding (2026-11-26)

- Added trusted department-scope enforcement to HR onboarding case creation/receipt, employee approval, task updates, document/equipment handling, account activation and case reads.
- Onboarding list queries now apply department scope in PostgreSQL before pagination. Missing scope fails closed.
- Added tests for scope denial, missing resolver and SQL-level department filtering.
- Still not activated: separate HR database migration, Careers/identity/private-file/asset adapters and the gateway dispatcher composition remain release gates.


## Phase 84C — HR onboarding gateway contract (2026-11-26)

- Added an authenticated HR onboarding HTTP dispatcher for accepted-hire receipt, HR approval, task lifecycle, restricted document references, equipment custody, activation invitations and department-scoped reads.
- Registered seven capability-gated onboarding route families with non-overlapping prefixes. Added the explicit `hrEmployeeOnboarding` adapter key; route readiness remains incomplete until a real onboarding service is configured.
- Added tests for route collision validation, verified actor propagation, strict request fields and query validation.
- No onboarding dispatcher has been activated in Render and no Careers, identity, private-file or asset integration is represented as live.


## Phase 84D — Conditional HR onboarding adapter composition (2026-11-26)

- HR product adapter now conditionally composes the onboarding service and dispatcher from the dedicated HR pool only when an absolute `BARKALMO_HR_ONBOARDING_INTEGRATIONS_MODULE` is configured.
- The integration module contract requires trusted Careers offer verification, identity verification/activation invitations and private-file verification. Invalid integration contracts fail closed.
- Central capability and department-scope resolution remains authoritative; HR persistence remains separate.
- Configuration names are documented in `.env.example`. No HR database URL or integration module is configured in Render, so the dispatcher is not mounted.


## Phase 85 — Employee exit foundation (2026-11-26)

- Added dedicated HR employee exit persistence migration 013 and PostgreSQL repository for approval, clearance, final-payroll review, access revocation and replacement requisition state.
- Employee lifecycle updates persist their exit-case reference with optimistic concurrency, supporting idempotent recovery.
- Added authenticated, capability-gated exit endpoints with distinct prefixes and tests for route registration, caller identity and strict payloads.
- Exit dispatcher remains unavailable until the HR database and trusted identity-revocation integration are configured. No payroll transfer or Careers vacancy publication is performed by this workflow.


## Phase 86 — HR database provisioning and runtime credentials (2026-11-26)

- Confirmed the dedicated Supabase project `Barkalmo HR` (`lelhitonszdahndwibai`) is healthy and separate from the central identity project.
- Applied HR migrations 012 (onboarding), 013 (employee exit) and 014 (runtime grants) after verifying the existing HR core schema. Confirmed RLS and application-role policies on the new tables; no employee records were inserted.
- Created a dedicated non-superuser runtime login inheriting the HR app role, verified its database privileges and stored its generated password as a Render secret.
- Updated the HR PostgreSQL pool to accept exact Supabase session-pooler host/user/password configuration with TLS, a 3-connection maximum and host validation.
- Remaining configuration dependency: exact session-pooler hostname from the Barkalmo HR project's Connect panel. The HR adapter module list is intentionally not enabled until this host is supplied and a connection can be tested.


## Phase 87 — Website Builder account cloud projects

- Mounted authenticated project create/list/read/save/version-history endpoints through the central Ecosystem gateway.
- Connected the Website Builder editor to the shared Barkalmo account session and cloud project API, with a project selector, new-project action, account-scoped loading and versioned saves.
- Added immutable project snapshots and atomic optimistic concurrency in the PostgreSQL store; owner predicates are applied inside every repository query.
- Applied Supabase migration `20261127150000_website_builder_cloud_projects.sql`; verified both tables have RLS enabled and forced, with backend-only policies.
- Platform integration tests and Vite production build passed. The complete test workflow still reports existing unrelated failures.
- Render deployment for commit `e54a7be994cf20707ecd1757307acfa8ab06b87e` is live.
- This phase does not implement publish/hosting, isolated build workers, free subdomain allocation, custom-domain/DNS/SSL, billing or usage enforcement. Those remain pending.


## Phase 88 — Professional Services customer intake

- Added a shared customer request portal for Data Analytics, Digital Marketing, Professional ICT, Website Development, Software Development, MS Office/Productivity Training and AI/ML solutions.
- Connected the Data Analytics, Digital Marketing and Professional Services public pages to the account-authenticated request workflow.
- Added customer-owned request history, a protected administrator queue, quote-controlled proposal status, explicit transitions, optimistic version checks and durable request events.
- Applied Supabase migration `20261127160000_professional_services_intake.sql`; verified forced RLS and backend-only policies on catalogue, request and event tables.
- Platform integration tests and production Vite build passed. The complete test workflow continues to report existing unrelated baseline failures.
- Render deployment for commit `ba8fadf61028185416d010a393f8072b99b36b49` is live.
- Payments, private file uploads, milestones, invoice automation, deliverable downloads and timesheets remain pending; the intake brief is not a secure file-upload channel.


## Phase 89 — Academy learning data foundation (2026-11-27)

- Added isolated `academy_private` schema for course catalogue, ordered modules/lessons, account-linked enrolments, lesson progress, assessment attempts and certificates.
- Forced RLS on all seven tables and revoked direct client-role access; intended data access is through trusted server-side handlers.
- Seeded only the previously specified Digital Marketing Beginner/Intermediate/Expert levels (KSh 3,000 / 6,000 / 7,000), facilitator Agnes Adongo and four weekly module placeholders per level. No lesson content or assessment rules have been fabricated.
- Documented Academy as distinct from LMS School. Enrolment begins in `awaiting_payment`; verified payment activation and lesson access controls are still required.
- This is a schema foundation only. Migration is not yet applied, and public catalogue, learner/tutor/admin APIs, screens, assessments, certificate rules, payment reconciliation and end-to-end verification remain pending.


## Phase 90 — Academy full catalogue and learner API (2026-11-27)

- Added the full known Academy course catalogue: Digital Marketing (three confirmed tiers), Microsoft Office Suite, Data Analysis with R/Python/Stata/SPSS, Machine Learning with R/Python, AI & Innovation, Web Page Creation & Development and Professional ICT Skills.
- Confirmed Digital Marketing fees remain KSh 3,000 / 6,000 / 7,000, facilitator Agnes Adongo and four weekly modules per tier. Unknown fees, levels, durations, tutors and syllabi remain unset; they are not treated as free courses.
- Applied Academy schema and full-catalogue migrations to the Ecosystem Supabase project. Verified 13 published catalogue entries and forced RLS on Academy tables.
- Added public catalogue, authenticated enrolment requests/list, gated course-content and learner progress APIs, plus the Academy portal page at `/academy.html`.
- Requests for unpriced courses enter `awaiting_quote`; fixed-price requests enter `awaiting_payment`. No payment activation is implemented yet; content stays locked until trusted activation.
- Academy remains distinct from LMS School. HR and Family System data are not included.
- Code/CI validation and deployment remain in progress for this phase; do not claim the Academy portal is live until Render deployment and browser-level verification are confirmed.


## Phase 91 — Academy portal deployment verification (2026-11-27)

- Academy catalogue and learner API PR #18 merged as `d8b2149804c0e3361b7b6391e3566e797ee7b4a7`.
- Render backend deployment `dep-dc4bft5bedkc73deh2ag` is live; startup logs show the service is running.
- Render static preview deployment `dep-dc4bft5bedkc73deh2o0` is live and includes `/academy.html`.
- Platform integration tests and production Vite build passed. The full test workflow still fails on existing unrelated tests (including finance repository fixture, service registry, team-operations sanitization, usage metering and website asset ownership); no Academy test was among the reported failures.
- Supabase verification confirmed 13 published Academy entries and forced RLS on the course table (and migration had applied forced RLS to all seven Academy tables).
- Live custom-domain/browser end-to-end acceptance remains unverified; current accessible preview is the Render preview domain.


## Phase 92 — Academy administrator and tutor workspaces
- PR #19 merged as `815ea598d660f9e943fb3f483324d8d5d956837c`; follow-up startup import correction committed as `a1ea36c7dbb4187c655f43c04b766bb081761449`.
- Academy admin APIs support course catalogue management, fee/pricing state, delivery modes, course publication/enrolment windows, facilitator display name and tutor account assignment.
- Tutor APIs and `/academy-operations.html` support assigned-course views, module creation, lesson draft authoring and publication state; tutor assignment is checked server-side.
- Migration `academy_admin_tutor_workspaces` applied to Ecosystem Supabase project. Verified the new tutor assignment, module publication and lesson updated-at columns.
- Platform integration tests and Vite production build passed. Full test suite remains red on existing unrelated failures (including legacy website-builder tests); Academy operations tests pass in the platform suite.
- Render static and API services deployed the follow-up commit and API startup logs show the platform adapters initialized successfully. Browser-level acceptance remains unverified because the preview host could not be opened by the web viewer.
- Verified preview route: `https://barkalmo-ecosystem-preview.onrender.com/academy-operations.html`.
- Still pending: payment reconciliation/activation, richer lesson content and attachments, module publication workflow, assessments/grading, schedules/attendance, certificates and tutor capability assignment to the appropriate staff role.


## Phase 93 — Academy quotations, learner payment submissions and verification
- Added `awaiting_quote` to the enrolment status constraint so quote-required course requests can be stored correctly.
- Added quote fields, enrolment fee/currency snapshots, payment verification metadata, a private payment-submissions ledger and an enrolment event timeline. All new Academy tables use forced RLS and revoke direct client-role access.
- Added assignable `admin:academy:payments:verify` capability to the access capability catalogue. Existing Academy capabilities continue to govern course administration, learner queue visibility, tutor assignment and tutor workspace access.
- Learners can view quotations and submit payment method, amount, currency, receipt reference and optional payer phone. Submissions remain pending review; no client action activates access.
- Staff can issue a quote, verify or reject a submitted reference, and only an authorized verification action matching the exact amount and currency activates the learner's enrolment.
- Added the learner payment form to `/academy.html` and the staff review queue at `/academy-enrolments.html`; linked it from the staff/tutor workspace.
- Fee snapshots prevent later course catalogue price changes from changing the amount already owed by an enrolled learner. Re-enrolment after cancellation/refund resets stale quote and activation data.
- Supabase migrations applied and RLS/forced-RLS verified for the new tables. Platform tests and production build passed on commit `bf17d69b2cad88673482af0ab08ddd93526c570d`; the full suite still reports unrelated existing legacy failures.
- Render API and static services are live on commit `bf17d69b2cad88673482af0ab08ddd93526c570d`. Browser-level acceptance and custom-domain verification remain outstanding.
- Current payment handling is manual receipt-reference review; automated M-Pesa/Paystack/bank gateway integration and secure proof uploads are not yet enabled.


## Module completion, public release and roadmap exit gate

A module is not complete merely because an HTML page, preview, navigation card or administrator screen exists. A module may be marked `live` and removed from the active roadmap only after all applicable checks below have passed:

1. **Customer access:** the public service page is published in the Ecosystem portal, opens without a 404, is mobile-usable and provides the actual customer journey (discovery, registration/sign-in where required, request/order/enrolment, status tracking and support).
2. **Feature completeness:** every customer-facing feature promised for that module works end-to-end; no placeholder buttons, fake success states or dead links.
3. **Integration:** customer UI, authenticated APIs, persistence, notifications, pricing/billing and payment flows are connected to the correct product-owned data store and provider configuration. Unconfigured payment methods remain unavailable and must never simulate payment success.
4. **Operations:** the relevant administrator, staff, tutor, merchant or operator workspaces are connected and can fulfil the customer journey, with role-scoped access and audit events.
5. **Security:** server-side authorization, ownership checks, input validation, rate limits and private-data boundaries are verified. A super-admin's privileges must not leak into a normal customer or other role session.
6. **Verification:** automated tests, production build, migration checks and deployed route checks pass; the production page and APIs are reachable. Any external provider requiring credentials is either verified end-to-end or explicitly shown as unavailable—not described as complete.
7. **Acceptance:** the module's release checklist records the deployed customer URL, admin URL, API coverage, tests and deployment revision.

Only after this gate is satisfied:
- change the module status to `live` in the public module catalogue;
- remove it from the active roadmap view (retain it in the live/audit register and public directory);
- expose it in the appropriate customer, staff and administrator navigation;
- continue monitoring it as a live product, and return it to the roadmap if a material feature or integration regresses.

A page being created is an implementation milestone, not a completion milestone. The active roadmap should contain unfinished work only. Family System and Barkalmo DB remain separate from this Ecosystem.

## Phase 94 — Community Hub portal connection (2026-11-28)

- Connected the Community Hub catalogue entry to the independently hosted workspace at `https://community.barkalmo.co.ke/`; the portal now exposes both service details and a direct workspace launch.
- Replaced the stale “integration pending” service page with a live service overview, primary Community URL and Render-host fallback.
- Confirmed the standalone Community Render service is live on the Free plan, on its existing repository and service ID. Its separate database, authentication and permission model remain independently owned.
- Explicitly disclosed that Community currently uses its own sign-in session. A unified Ecosystem SSO issuer, account-linking flow and shared session are not verified and remain pending; do not describe Community as single-sign-on complete.
- This is a connected workspace foundation, not a claim that every Community capability has passed end-to-end acceptance. Verify sign-in, groups, DMs, announcements, media/files, calls and role-based moderation in the deployed browser before promoting the module to customer-ready `live`.
- No database was merged, no paid Render service was created, and no AI image/video capability was added.

## Phase 95 — 90% readiness integration workstream (2026-12-02)

- Expanded the administrator integration inventory from six connectors to a product-wide view covering the central database/identity, dedicated HR database, payroll statutory calculator, private HR documents, Barkalmo AI, Code Studio execution, LMS admin bridge, Website Builder private assets, email, Community/LMS SSO, module path upstreams and optional SMS/WhatsApp.
- Added partial-configuration reporting and an explicit configuration-presence disclaimer. Secret values are never returned.
- Added the authenticated Workforce Planning workspace at the private /digital/admin-workforce/ path. It reads departments, approved positions and staffing analysis from protected HR APIs; position creation requires an audit reason; Careers draft handoff is restricted to uncovered approved vacancies and never publishes a vacancy.
- Added regression tests for integration readiness and Workforce Planning UI/API contracts.
- Live Render API startup logs (2026-12-01) verify the central API process, dedicated HR schema, Barkalmo AI connector, Website Builder S3/scanner configuration, Careers notifications, commerce notifications and invitation delivery worker initialization. The same logs show the Kenya statutory calculator is not configured, private HR document storage credential is absent, and SMS/WhatsApp channels are disabled.
- This phase is not a 90% production acceptance claim. Remaining module-specific migrations, credentials, deployed smoke tests, tenant/role verification, provider callbacks and customer acceptance are tracked in docs/90-PERCENT-ECOSYSTEM-READINESS.md.

## Phase 96 — cross-repository module connection and smoke verification (2026-12-02)

- Configured Ecosystem API path upstreams for Community Hub, LMS School, Careers, Code Studio web/API and Family System; Code Studio isolated runtime credentials are configured on the central API, worker and Code Studio API.
- Merged Code Studio PR #2 to its Render deployment branch, switching production API requests to the same-origin /digital/code-studio base.
- Merged Careers PR #2 to prevent its canonical-host redirect from looping when requests arrive through the trusted /digital/careers proxy prefix.
- Added same-domain directory routes for cybersecurity, data-analysis classroom, data analytics, digital marketing, web development, software development and professional services.
- Added live module smoke tests and route coverage tests. The first live smoke test verified core health, runtime worker, Code Studio API, Community and LMS paths; it caught a Careers redirect loop, which is now fixed in source and awaiting post-deploy verification.
- Current module catalogue: 39 total; 7 live, 4 connected, 24 foundation, 4 planned. 35/39 (89.7%) have a code/foundation entry, but only 11/39 (28.2%) are marked live or connected. This is not 90% production readiness.
- The evidence-based blockers and next gates are tracked in docs/90-PERCENT-ECOSYSTEM-READINESS.md. No DNS cutover, staging DB exposure, employee sample records, payroll activation or payment-account changes were made.

## Phase 97 — smoke-verified directory connections (2026-12-02)

- The module catalogue now records 7 live, 13 connected, 16 foundation and 3 planned modules (39 total). 36/39 (92.3%) have an implementation foundation or better; 20/39 (51.3%) are live or connected. This is not a production-readiness percentage.
- Live smoke tests passed for the central API, runtime worker, Code Studio API, digital directory, Community, LMS School, Careers, Code Studio and Family paths, seven professional-service pages, Code Studio bundle delivery and Code Studio path-proxied runtime discovery.
- Code Studio's relative production API base and isolated runtime worker connection are live.
- Careers now bypasses its standalone canonical redirect for the trusted gateway prefix and generates canonical/absolute links only from the allowlisted Barkalmo apex, www or Ecosystem API host.
- The same-domain public hostname still requires Cloudflare Worker deployment. SSO/admin bridge, payroll, HR private storage, Ordering/Rides durable persistence, Investor compliance and production Barkalmo DB remain release blockers.
