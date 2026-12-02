# Ecosystem 90% readiness workstream

Snapshot: 2 December 2026. This is an engineering readiness target, not a claim that all services are production-ready.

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
- HR payroll statutory calculator is not configured and correctly fails closed.
- HR private document storage service-role credential is not configured. Scanner configuration is present, but private document operations remain unavailable.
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
| Payroll | Preparation foundation exists | Kenya statutory calculator module, private payroll documents, accountant approval, payment evidence and reconciliations |
| Employee documents | Scanner configured | HR storage service-role credential and private bucket policy verification |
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
