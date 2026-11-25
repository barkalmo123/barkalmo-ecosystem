# Barkalmo Ecosystem — Unified Build and Single Release Contract

Purpose: consolidate the complete Barkalmo ecosystem into one coordinated implementation and one release candidate. This register replaces fragmented, one-dashboard-at-a-time delivery. Engineering dependencies may be completed in parallel, but no module is complete merely because its page exists.

Release target: one coherent Barkalmo experience from public entry and account creation through role-aware workspaces, product services, payments, reporting and administration.

## 1. Non-negotiable architecture

1. Barkalmo is one technology company and umbrella ecosystem, with cyber services inside the company.
2. Preserve the existing public Barkalmo website during migration. Do not replace or redirect it until parity and acceptance are proven.
3. The central ecosystem database owns identity references, organization membership, roles, capabilities, product entitlements, shared audit metadata and integration registry. It does not become the storage database for every product.
4. Each product owns its business data and database/API. Integrate through authenticated, versioned APIs and signed events; never through cross-product table access.
5. Barkalmo Database v1.0 remains an independent product/service, integrated only through its approved API.
6. Academy and LMS School are distinct products. Code Studio and data-analysis classroom are service rooms inside the Barkalmo ecosystem.
7. A page is not a working service. Acceptance requires UI, API, persistence, permissions, audit, error handling, monitoring and end-to-end tests.
8. Operational dashboards must not contain fabricated sample records. Missing integrations show a clear unavailable/pending state.
9. Keep existing Render Free resources where possible. Do not create paid services/databases or enable billing without explicit approval.
10. Secrets remain in provider secret stores. Never place credentials or service-role keys in browser bundles, Git, logs or chat.

## 2. Unified account and access journey

The account journey must work end-to-end: public landing and service discovery; sign-in; invitation-based account creation; email verification; password recovery; secure sign-out; session validation/revocation; account settings; and step-up authentication for privileged actions.

One account may hold multiple roles and product memberships. Role/capability resolution is server-side. Hiding a button is not authorization. The first superadmin bootstrap must be controlled, auditable, one-time and removed after verification. The authorized superadmin identity includes moses@barkalmo.co.ke; duplicate accounts must be verified by immutable Auth subject, not matching email text alone.

After sign-in, route each person to a unified workspace based on actual memberships and capabilities. Do not send every account to the administrator dashboard. Invitation creation, acceptance, expiry, resend and revocation are audited. Public self-registration remains disabled unless a product explicitly approves it.

## 3. Dashboard system — one shell, role-filtered workspaces

Build one responsive dashboard shell with shared navigation, notification centre, profile/security controls, help, search, status indicators and consistent design. Cards, navigation and actions are computed from server-authorized capabilities and connected service health.

| Workspace | Required views |
|---|---|
| CEO / Superadmin | Organization health, users/roles, product activation, HR, finance/accounting, approvals, merchant operations, Academy/LMS, service delivery, usage/billing, audit, integrations and settings |
| Platform administrator | Invitations, product registry, role assignments, integration health, audit/security, support and settings; no automatic access to salary/bank details |
| HR manager | Employee directory, departments, onboarding, records, attendance, leave, shifts, performance, assets, exits, payroll preparation and payment status |
| Finance manager / accountant | Chart of accounts, income/expenses, budgets, suppliers, approvals, journals, bank statements, settlement/reconciliation, authorized payroll amounts and reports |
| Department manager | Scoped team directory, attendance/leave approvals, work allocation, workforce requests and department reports |
| Employee | Personal profile, employment details, attendance, leave, shifts, assets, tasks, learning, payslip/payment status and self-service; compensation amount only when authorized |
| Candidate / applicant | Living profile, education, qualifications, experience, portfolio, CV upload/extraction, review/correction, vacancies, applications and interview status |
| Recruiter / Careers administrator | Requisitions, vacancy drafting/approval, applicant pipeline, evidence-based review, interviews, offers and approved HR handoff |
| Learner / student | Course discovery, enrolment, lessons, assignments, assessments, progress, certificates, payments and support |
| Tutor / facilitator | Assigned courses, cohorts, content, attendance, assessments, grading and learner support |
| LMS School roles | Separate school administrator, teacher, learner, parent/guardian and finance workspaces |
| Merchant | Onboarding/KYC status, storefront, products, stock, orders, payment status, settlements, staff and SEO |
| Customer | Service discovery, checkout, orders, receipts, payment history and support |
| Cyber operations | Service catalogue, customer requests, tickets, queue, assignments, inventory, shifts, receipts and reports |
| Code Studio / AI user | Projects, workspaces, supported runtimes, usage quotas, model/tool access and collaboration |
| Community member / moderator | Groups, messaging, media, calls, moderation, reports and member settings |
| Investor / partner | Approved opportunities, disclosures, statements and reports, only after compliance and payment controls are approved |

A module appears only when the user's capabilities allow it. Unavailable modules must not expose actions that imply they are operational.

## 4. Complete product and service inventory

### Company operations and people
- Organization structure, departments, positions, workforce budgets and reporting lines.
- Employee records, onboarding, induction, documents, asset custody, performance, training, leave, attendance, shifts and exit/clearance.
- Payroll preparation, review, approval, payslips, payment-status reporting, salary confidentiality and reconciliation.
- Careers: candidate living profiles, CV extraction and user confirmation, vacancy creation, AI drafting, structured matching with evidence, application stages, interviews, offers and approved recruitment-to-HR handoff.
- Team collaboration: tasks, projects, teams, internal workspaces, file exchange, notifications, approvals and calendar.

### Finance and commerce
- Company finance: income/expense, budgets, suppliers, procurement/expense approvals, settlement evidence and reporting.
- Double-entry accounting: chart of accounts, balanced journals, immutable reversal workflow, accounting periods, bank import, matching, reconciliation and close controls.
- Billing, subscription plans, usage metering, entitlements, invoices, payment webhooks, refunds and reconciliation.
- Business E-shops: merchant applications, admin approval, merchant portal, catalogue/inventory, storefront search/tags/SEO, checkout, payment onboarding, settlement and money-flow visibility.
- Ordering and fulfilment: order lifecycle, customer tracking, dispatch/delivery, refunds and support.
- Investor platform remains disabled until legal/compliance review, disclosures, custody/payment design and approval are complete.

### Learning, technology and cyber
- Barkalmo Academy: MS Office, R/Python/Stata/SPSS, data analytics, machine learning, AI/innovation, web development, digital marketing and cyber courses; tutor/facilitator, enrolment, learning, assessments and certificates.
- LMS School remains a separate school product with its own roles and records.
- Code Studio: browser editor, supported language runtimes, project persistence, safe isolated execution, collaboration, supported desktop/Android packaging and artifact delivery.
- Barkalmo AI: provider routing, model policy, quotas, tool permissions, audit, privacy controls and product-specific AI workflows.
- Community Hub: account linking, groups, private/group messaging, attachments, voice/video, moderation, notifications and AI assistant interactions under approved tagging/consent rules.
- Hybrid Cyber: online and physical service requests, queue/ticketing, staff operations, inventory, payment/receipt and customer support.
- Data-analysis classroom and professional analytics services integrated into the ecosystem experience.

### Creation tools and digital services
- Website Builder: templates, visual editor, custom code, responsive preview, draft/version/publish, safe build isolation, free Barkalmo subdomain, custom domains, DNS, SSL, backups and quota enforcement.
- E-commerce Store Builder, distinct from the merchant marketplace, with store creation and publishing.
- Portfolio Builder with editable content, galleries, preview, publishing and domain options.
- Creative Studio: CV/resume builder, AI application-letter drafting, image editing, export and private asset storage.
- Professional service requests, client portal, proposals, milestones, delivery and support.

## 5. Database and integration topology

| Data owner | Data boundary | Integration requirement |
|---|---|---|
| Central Ecosystem DB | Auth subject references, organization, memberships, roles, capabilities, product grants, audit metadata, integration registry | Supabase Auth and private server-side repository/API |
| HR DB | Employees, departments, attendance, leave, shifts, payroll, assets, lifecycle and HR audit | Restricted HR backend role, RLS and API-only access |
| Careers DB | Candidate profiles, CV extraction metadata, vacancies, applications, interviews and offers | Careers API; approved hire event to HR, never shared tables |
| Finance DB | Ledger, accounting periods, budgets, suppliers, approvals, statements, settlements and audit | Finance API and transactionally persisted journals |
| Academy DB | Courses, tutors, enrolments, learning content, assessments and certificates | Academy API |
| LMS School DB | School, classes, teachers, learners, guardians, assessments and school finance | LMS API |
| Code Studio DB | Projects, versions, execution metadata and collaboration state | Code Studio API; execution isolated from database control plane |
| AI service store | Provider configuration references, usage, policy decisions, tool audit and job metadata | AI gateway; provider secrets only in server secret store |
| Community DB | Groups, membership, messages, media metadata, moderation and call metadata | Community API and approved identity bridge |
| Commerce / merchant DB | Merchants, catalogues, stock, carts, orders, payment references and settlements | Commerce API; provider-confirmed payment state |
| Builder / asset store | Tenant projects, pages, versions, assets, domains and publishing metadata | Builder API and tenant-isolated object storage |
| Cyber operations DB | Service tickets, queue, inventory, staff assignment, receipts and service status | Cyber operations API |
| Barkalmo DB v1.0 | Independent database product's own records and internals | Documented product API only; never direct schema coupling |

Each product database needs an explicit migration owner, backup/restore test, retention policy, least-privilege service role, RLS/grants, connection limits, audit events and health/readiness check. No paid database should be provisioned without approval.

## 6. Cross-cutting production controls

- Authentication: verified issuer/audience/subject, secure session strategy, revocation, recovery and MFA/step-up for privileged workflows.
- Authorization: capability checks at gateway and domain service, tenant/department scope in SQL, no trust in browser-supplied role names.
- Audit: actor, action, target, reason, correlation ID, timestamp and before/after references; append-only where required.
- Privacy: data minimization, Kenyan data-protection requirements, retention/deletion workflows, sensitive-field encryption and access logging.
- Payments: provider-signed webhooks, idempotency, reconciliation and distinct pending/paid/failed/refunded/reversed states. Browser redirects never prove payment.
- Salary visibility: payment status and salary amount are separate permissions; salary amounts are never exposed to ordinary employees or unauthorized department managers.
- AI: user confirmation of extracted CV/profile details; explainable evidence for candidate matching; hobbies excluded from ranking; no unsupported claims or automated rejection without approved human review.
- Files: private storage, MIME/size checks, malware scanning, signed short-lived links and tenant ownership checks.
- Code execution: isolated, resource-limited workers with no platform secrets or cross-tenant access.
- Reliability: timeouts, bounded retries, idempotency, dead-letter handling, backups, restore tests, health/readiness, redacted logs and alerting.
- Accessibility: keyboard support, semantic controls, contrast, responsive layout and clear error/success states.
- Commercial safety: server-side entitlements and quotas; clear free limits, paid limits, taxes, renewals and refunds. No silent charge or unapproved provider activation.

## 7. Consolidated verification and release gates

The release candidate is accepted only when all gates pass:

1. Build and test: full repository suite green; Vite build green; dependency/security scan reviewed. Known legacy full-suite failures are blockers, not silently excluded.
2. Identity: invite/create, verify, sign-in/out, recovery, session revocation, duplicate superadmin verification and role/capability routing tested.
3. Authorization: positive and negative tests for every role, product, tenant and department scope; direct API calls cannot bypass UI permissions.
4. Persistence: create/read/update/archive flows use real product databases; no in-memory or hard-coded fallback; migrations and rollback reviewed.
5. End-to-end workflows: Careers-to-HR, employee-to-payroll, payment-to-order/settlement, course-to-enrolment/certificate, merchant-to-checkout/settlement, builder-to-publish/domain and Code Studio-to-isolated-runtime.
6. Security: RLS/grants, secret scanning, dependency review, upload safety, injection/CSRF/CORS/rate-limit tests, webhook signature/idempotency and audit coverage.
7. Operations: logs, metrics, alerts, backups, restore exercise, provider outage behavior, runbooks and ownership.
8. UX: each role sees its own dashboard, all enabled actions work, unavailable modules are labelled, no fake records or dead links.
9. Commercial: no paid Render/Supabase resource, billing activation or payment-provider live-mode switch without explicit approval.
10. Acceptance: preview tested by the owner; production domain cutover only after written approval and public-site parity checks.

## 8. Current verified baseline — do not overstate

- Central identity/access and gateway foundations exist.
- HR core schema, query hardening and backend-only RLS policies have been applied to the dedicated HR project. Render reports the API deployment live with HR connection variables and product adapter configured. This is not yet proof of successful live HR CRUD/readiness.
- Employee and department pages are connected to HR API routes, but end-to-end browser verification remains outstanding.
- Careers, finance, payroll, workforce, commerce, builders and other product foundations exist to varying degrees; many adapters, product databases, routes, provider integrations and dashboards remain incomplete.
- The repository's documented full test baseline is 456 tests, with 40 previously failing. Focused platform CI is not a substitute for a green full suite.
- Current navigation intentionally exposes only modules with real pages/API routes. Do not add unfinished modules to live navigation merely to make the dashboard look complete.
- Render Free deployment is a preview/testing environment. No production readiness or domain cutover is implied.

## 9. Delivery operating rule

Work toward one integrated release candidate. Complete internal dependency work in parallel where safe, but report progress against this master register rather than as isolated module prompts. Do not repeatedly ask the owner to choose the next module. Escalate only decisions requiring owner consent: spending, live payment activation, domain cutover, legally sensitive policy, irreversible data migration or privileged security changes.

At each checkpoint report: completed and verified; implemented but unverified; blocked; owner decision required; and release-gate status.
