# Ecosystem 90% readiness workstream

Snapshot: 3 December 2026. This is an engineering readiness target, not a claim that all services are production-ready.

## Live verification update — 3 December 2026

- The latest Render API and web deployments are live.
- The unified-directory smoke test now checks all 28 in-scope connected/foundation module entry paths (the separate Family System remains outside Ecosystem scope). All checked paths returned HTTP 200; this verifies page delivery and routing only, not authenticated feature acceptance.
- The smoke test verifies Community Hub and LMS health routes, Careers same-domain canonical routing, Code Studio assets, and the central Code Studio execution gateway's unauthenticated rejection behavior.
- The platform test suite, ecosystem verification workflow, and expanded unified-directory smoke test passed on the latest main commit.
- The central API readiness endpoint reports 188/203 dispatcher routes configured. The 15 missing dispatchers are the 11 Company Finance routes and 4 company-disbursement/provider-callback routes. Their adapters remain deliberately disabled until reviewed finance migrations 007, 031, 032 and 033 are applied. No production migration was applied as part of this update.
- HR remains on its dedicated database. The HR schema is detected, but the company-owned payroll rules engine and scoped private employee document API are now implemented in code. Production remains gated on capability-catalogue migration, authenticated Super Admin acceptance, and the HR private-storage service-role credential; document workflows remain fail-closed until storage and scanner credentials are present.
- The Community Hub Render Blueprint now specifies a free web service and the existing Supabase database connection. The Blueprint still requires its DATABASE_URL to be supplied from the existing Supabase project before the new service can be created. No separate Render database was added.
- Do not interpret the successful HTTP 200 checks as confirmation that each workspace's CRUD, permissions, tenant isolation, notifications, storage, or payment workflows have passed end-to-end acceptance.

## What 90% means

The target is that every scoped module has:
1. A real portal entry and a named owner/product boundary.
2. Its API routes mapped to the correct dispatcher or an explicitly named upstream.
3. A product-owned persistence boundary and migration status.
4. Server-verified identity, authorization, tenant/department scope and audit where needed.
5. Operational workflows, notification hooks and payment gates appropriate to the product.
6. Automated regression tests and a production build.
7. A deployed smoke test and an owner acceptance record.

A directory link, navigation card, static preview, configured environment variable or passing unit test alone does not satisfy this gate.

## Verified from the live Ecosystem API startup logs

- The Ecosystem API process starts and reaches Render's live state.
- Dedicated HR schema readiness reports hr_private / dedicated-hr verified.
- Barkalmo AI Engine connector reports configured.
- Website Builder private media runtime reports storage and malware scanner configured.
- Careers notification polling, commerce order notification polling and invitation delivery polling start.
- Africa's Talking SMS and WhatsApp delivery are not configured.
- Company-owned payroll rules engine is mounted; no government payroll calculator is used. Payroll remains blocked until an effective Super Admin-approved ruleset and the required capability grants are present.
- Private employee document API is mounted with owner/department checks, private signed upload/download tickets, PDF/DOCX validation and malware-scan gate. HR private document storage service-role credential is not configured; private document operations remain unavailable until configured.
- These startup observations verify configuration/initialization, not every provider's end-to-end delivery.

## Work completed in this workstream

- Expanded the administrator integration inventory to cover the central database, central identity, dedicated HR database, statutory payroll calculator, private HR documents, AI, Code Studio runtime, LMS administration bridge, S3 asset storage/scanning, email, Community/LMS SSO, all path-proxy upstreams, and optional SMS/WhatsApp.
- Added a distinct partial-configuration state and made the endpoint explicitly disclose that it reports configuration presence only, not live network connectivity.
- Added tests that verify missing runtime, HR, module upstream and messaging configuration is reported without exposing secret values.
- Added the authenticated Workforce Planning workspace under the private /digital/admin-workforce/ path. It reads department, approved-position and staffing-analysis data through protected HR APIs, requires an audit reason for position creation, and only creates a Careers draft suggestion for an uncovered approved vacancy. It does not publish vacancies or show compensation amounts.
- Documented required environment variable names in .env.example; values remain blank where secrets or upstreams are not verified.

## Integration register and blockers

| Module / connection | Current evidence | Remaining release gate |
|---|---|---|
| Core Ecosystem API | Render live; central DB-backed adapters initialize | End-to-end route coverage and authenticated smoke checks per route |
| HR / departments / workforce | Dedicated HR schema verified; workforce services and protected routes exist | Verify workforce API with a permitted HR session; complete position catalogue and approval flow acceptance |
| Payroll | Company-owned rules engine and versioned approval workflow implemented | Super Admin capability grants, authenticated ruleset UI/acceptance, finance approval, payment evidence and reconciliation |
| Employee documents | Scoped private employee document API and malware gate implemented | HR storage service-role credential, capability migration, bucket-policy verification and authenticated upload/download acceptance |
| Barkalmo AI | Connector configured | Test chat, streaming, consent, quotas and each consuming module's authorization boundary |
| Website Builder | Private S3-compatible storage and scanner configured | Test upload, scan/quarantine, project persistence, preview, publish and custom-domain workflow |
| Code Studio | Separate Code Studio web/API and runtime worker services exist | Confirm central runtime URL/token, worker authentication, health, execution language matrix, ownership and WebSocket proxy tests |
| LMS School | Independent Render service and admin/SSO foundations exist | Apply/verify product migrations, configure bridge and SSO secrets, test institution onboarding and tenant isolation |
| Community Hub | Independent Render service and central SSO code exists | Configure exact SSO callbacks/secrets, verify existing-account linking, logout, groups, DMs, media, calls and moderation |
| Careers | Product and notification worker exist; vacancy/recruitment APIs integrated | Complete HR workforce position linkage, candidate/employer end-to-end tests and public route acceptance |
| Ordering / E-shops / Merchant | Checkout, catalogue, merchant and payment foundations exist | Live tenant payment-account onboarding, webhook signature checks, settlement/reconciliation and fulfilment acceptance |
| Rides | Booking/driver APIs and route engine foundations exist | Driver onboarding, location, fare provider, payment, notifications and real trip acceptance |
| Academy | Learning/enrolment/assessment workflows exist; payment references are manually reviewed | Automated provider callbacks/reconciliation, tutor uploads and browser acceptance |
| Family System | Separate Render service exists | Verify independent DB/migrations, governance and role boundaries before gateway exposure |
| Barkalmo DB | Separate staging service exists | Production v1.0 acceptance, backup/restore drills, security audit and production API; staging must not be exposed as live |
| Investor Platform | Money Market service exists in another workspace | Confirm whether this is the intended product; legal/compliance approval and no public fundraising until approved |
| Offline Company System | Separate product foundation exists | Local deployment, sync conflict resolution, backup and recovery acceptance |
| Data Analytics / Classroom | Service enquiry and scope foundations exist | Cohort scheduling, secure dataset intake, analyst workspace and governed report delivery |
| Digital Marketing | Service intake and quoting foundations exist | Campaign plans, client approvals, publishing and performance reports |
| Creative / Portfolio Builders | Editor and local/cloud draft foundations exist | Account sync, malware scanning, paid entitlements and public publishing |
| Domains / Hosting | Product scope documented | Registrar/DNS/SSL provider and renewal integration |
| Customer messaging | Email workers initialized | SMS and WhatsApp credentials, approved templates, opt-in and delivery receipts |

## Release rules

- Never create sample employee, merchant, investor, school, family or customer records to make a dashboard appear complete.
- Never enable a route to a staging database or a preview service as if it were production.
- Never enable payroll calculations while the statutory calculator is absent.
- Never enable private HR document upload/download while storage credentials and authorization are incomplete.
- Do not mark Community or LMS SSO complete based on code presence alone.
- Do not merge unrelated product databases into the central identity database.
- Do not mark an item live until its customer journey, admin operations, payment/notification dependencies, authorization and deployed smoke tests are accepted.
- Keep Render services on Free/Starter where feasible; do not add paid services as part of this workstream.

## Next execution order

1. Resolve the Code Studio runtime worker credentials and test cloud execution end-to-end.
2. Configure the Community Hub and LMS School SSO bridge only after verifying the product callbacks and migrations.
3. Finish Workforce Planning / Careers linkage and verify with HR-scoped sessions.
4. Complete payroll and private HR document dependencies without weakening fail-closed behavior.
5. Test ordering, merchant, M-Pesa and settlement flows using provider sandbox credentials.
6. Complete Academy payment callback/reconciliation and secure file acceptance.
7. Verify family and Barkalmo DB as independent products before adding production upstreams.
8. Finish public/service modules and operational dashboards, then run the complete cross-product release gate.

## Status

This workstream advances integration visibility and Workforce Planning. It does not claim 90% production readiness yet. The current evidence supports a substantial working foundation, but live account credentials, product-specific smoke tests, and operational acceptance remain necessary for the remaining services.

## Additional integration work completed (2 December 2026)

- The module catalogue contains 39 products/modules: 7 marked live, 13 connected, 16 foundation and 3 planned. Thus 36/39 (92.3%) have at least an implementation foundation, but only 20/39 (51.3%) are marked live or connected. This is implementation coverage, not 90% production acceptance.
- Same-domain upstreams have been configured on the Ecosystem API for Community Hub, LMS School, Careers, Code Studio web/API and Family System. The Community and LMS upstreams were already configured to allow the primary Barkalmo origin. Careers canonical redirects required a product-side fix; the fix is merged and its Render deployment is pending verification.
- Code Studio web now defaults to the relative production API base /digital/code-studio while preserving localhost for development. Its Render static site is configured with VITE_API_URL=/digital/code-studio. The Code Studio API and central Ecosystem API are both configured to use the authenticated isolated runtime worker; the worker and Code Studio API health endpoints return successful responses in the live smoke workflow.
- The Family System is routed through its existing authenticated Supabase-backed service. Its gateway smoke check passed; no family records or roles were changed.
- The digital directory now includes paths for Cybersecurity, Data Analysis Classroom, Data Analytics & Research, Digital Marketing, Web Development, Software Development and Professional/ICT Services. A route-coverage regression test checks every module path in the catalogue against a static route or named upstream.
- Workforce Planning is in main and uses protected HR department, position and staffing-analysis endpoints. It requires an audit reason for position creation and only creates a draft Careers handoff; it cannot publish vacancies.
- A live smoke test passed HTTP 200 for the central API health endpoint, isolated runtime worker health, Code Studio API health, the directory page, Community, LMS, Careers, Code Studio and Family same-domain paths, seven service landing pages, the Code Studio static bundle and path-proxied runtime discovery. The first smoke test caught a Careers redirect loop; the Careers service now skips its canonical redirect for the trusted digital gateway prefix and generates canonical/absolute links from an allowlisted forwarded host.

## Remaining blockers before a 90% production-readiness claim

1. Cloudflare Worker and /digital routes on barkalmo.co.ke are not deployed; the Pory apex remains unchanged.
2. Community Hub and LMS School SSO secrets/callbacks and the LMS admin bridge remain unconfigured; their independent migrations and tenant isolation still need confirmation.
3. Code Studio local authentication and AI provider integration still need central SSO/shared AI registration and an authenticated user job-execution acceptance test. Runtime service connectivity is configured, but a successful signed-in code run has not yet been demonstrated.
4. Careers needs a post-deploy same-domain smoke test and candidate/employer end-to-end acceptance.
5. Ordering/Rides remains behind its gateway until its local SQLite data store is moved to durable product-owned persistence; do not expose an ephemeral production database.
6. Family gateway is configured, but role-scoped smoke tests and governance/finance acceptance remain.
7. Investor Platform remains disabled pending confirmation of product scope and legal/compliance review. Barkalmo DB remains disabled because only a staging API was identified; do not expose staging.
8. Payroll remains fail-closed until the Kenya statutory calculator is verified. Private HR document uploads remain disabled until the HR storage service-role credential and private bucket policy are configured.
9. SMS/WhatsApp delivery remains optional and unconfigured. Tenant payment-account onboarding, webhook signatures, settlement and reconciliation still require sandbox/live acceptance.

The production-readiness target is therefore still in progress. Do not relabel the 92.3% foundation coverage as 90% operational readiness.
