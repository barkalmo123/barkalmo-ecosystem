# Barkalmo Production Consolidation Register

**Status:** Draft release-control baseline — not a production-readiness certificate.  
**Baseline:** `main` at `7c266c502769fc5b1a73d20466b35bdbd4d35978` (2027-01-01).  
**Rule:** No module is production-ready solely because a route responds, a Render service is deployed, or a PR is merged.

## Release structure

This is one coordinated release programme, not one unsafe cross-repository merge:
- **Ecosystem repository:** central directory, account/SSO, permissions, shared APIs, payment orchestration, service workflows, analytics, operational administration and first-party module routes.
- **Independent repositories/services:** retain their own source PRs and deploy gates. Their readiness evidence is linked to this release register; their source must not be copied into the ecosystem repository.
- **Data boundaries:** HR remains on its separate database and is excluded from cross-module analytics. Family systems remain out of scope. Finance and HR remain restricted to authorized internal roles.
- **Commercial safety:** do not enable paid transactions until provider callbacks, server-side verification, reconciliation, refunds/disputes and audit evidence are tested. Do not invent service prices.
- **Uploads:** quarantine until malware scanning returns a clean verdict. Scanner errors and non-clean verdicts fail closed.
- **External portals:** where a government or third-party portal requires customer credentials, OTP or consent, pause for customer participation; do not bypass its controls.

## Catalogue reconciliation

The live availability catalogue currently contains 16 registered modules. The broader product scope register contains 39 entries. Therefore 23 entries are not represented in the current availability catalogue and must be reconciled by stable module key, owning repository/service, customer/staff audience, route, data boundary, owner and availability policy.

The 16 catalogue records currently show 14 customer-facing modules as Public and Finance and HR as Admin-only. Preserve the Finance/HR restrictions. Catalogue state is not proof of operational readiness.

## Product coverage register

Every product family below must receive an explicit `not-started`, `blocked`, `in-progress`, `verified` or `restricted` status with evidence.

| Product family | Required production acceptance |
|---|---|
| Main ecosystem / customer workspace | Account creation, sign-in, recovery, session expiry, account profile, route access, mobile/desktop use, audit and error handling |
| Central Superadmin Control Centre | Module availability modes, maintenance windows/countdowns, least-privilege delegation, immutable audit, safe rollback |
| Cyber General Services | All service catalogue entries, requirements/questionnaires, upload validation and scanning, configured prices, initial payment, assignment, official submission, locked deliverable, separate unlock payment and download/email receipt |
| Business eShop / Merchant portal | Merchant onboarding, product/stock, customer orders, shipping, checkout, provider callbacks, settlement, refunds, loyalty and order tracking |
| Barkalmo Connect (separate repo) | Account/SSO, feed, messaging, media upload, moderation, video/audio transport, creator subscriptions/payouts, secure export, email/push workers, analytics, recommendations and native-device acceptance |
| Community Hub | Account linking, SSO, profiles, groups, roles, announcements, messaging, moderation, notifications and mobile acceptance |
| LMS School | Isolated school tenants, operational schema recovery, SSO, enrolment, plans/pricing, verified billing, lessons, attendance, assignments, grading, reports and backups |
| Careers | Employer/vacancy workflow, candidate applications, status, interviews, offers, notification delivery and authorized HR handoff |
| Code Studio | Central session, projects/files, database tenancy, runtime queue/worker, supported language runtimes, logs, quotas, secure artifacts and installer catalogue |
| Barkalmo AI | Provider health, model routing, file handling, streaming, usage metering, plan limits, abuse controls and secure generated artifacts |
| Academy / learning services | Course catalogue, tutor content, enrolment, learner progress, payment verification, certificates and support |
| Cinema Studio | Provider configuration, generation jobs, queues, moderation, media storage, render status, soundtrack workflow, downloads and usage billing |
| Creative Studio | Editing workflows, account-owned assets, private media sync, exports, AI features, collaboration, accessibility and paid entitlements |
| Website Builder / E-commerce Builder | Project persistence, safe preview, publishing, domains, storage, scanning, backups, rollback and account ownership |
| Portfolio Builder | Replace demo profile with account-owned portfolio data, save/edit, media, publish/unpublish and privacy controls |
| Investor Platform / Money Market | Admin controls, contribution ledger, verified funds, loan calculations, risk disclosures, suitability/compliance review, withdrawals and audit before public transactions |
| Ride Booking / ordering | Rider and driver accounts, dispatch, location consent, fare calculation, payments, trip lifecycle, safety, cancellation and receipts |
| Professional & ICT Services | Service requests, quotation, assignment, work evidence, customer approvals, payment and delivery |
| Data Analytics & Research / Classroom | Consent, secure upload, analysis jobs, supported statistical tools, export, review and deletion/retention |
| Digital Marketing | Campaign approval, account permissions, analytics provenance, budget controls and provider integration |
| Web / Software Development services | Request intake, scoping, quotation, assigned delivery, repository/artifact ownership and customer sign-off |
| Offline Company | Device enrolment, cryptographic proof, Superadmin approval, lease expiry/revocation, safe offline cache and Android/device acceptance |
| Ecosystem Intelligence & Reports | Aggregate-only ingestion, module allowlists, scheduled refresh, HR/family exclusion, scoped delegation, charts, export/import review and audit |
| Finance workspace | Restricted access, reconciled ledgers, payment/provider audit, reporting and separation from customer-facing data |
| HR workspace | Separate database, restricted employee/manager access, lifecycle, payroll controls, audit and no analytics leakage |
| Other registered tools and service lines | Reconcile all remaining master-register entries to stable module IDs, routes, owners, repositories, availability modes and the same acceptance gates |

## Confirmed blockers at baseline

1. **Cyber pricing:** 98 service options were observed in the live database with `pricing_mode='unset'`. No production paid-order launch until every purchasable option has an approved configured price and the service-specific payment policy.
2. **Cyber scanning:** PR #178 proposes shared Bouncer scanning with fail-closed behavior and aligns the private upload bucket limit to 8 MiB. Its five CI checks passed at the audit point, but the PR is not merged and its migration has not been applied.
3. **Per-service payment methods:** central administration has Paystack and M-Pesa Till foundations, but the full per-service selection for Paystack, M-Pesa STK, M-Pesa Till/Paybill and Airtel Money is not complete. Initial order payment and deliverable unlock must be separately configurable. Till/Airtel must remain pending until provider verification is implemented; customer screenshots/references alone must never unlock work.
4. **Code Studio API:** the live API service `barkalmo-code-studio-api-7s3t` is attached to `barkalmo/barkalmo-code-studio`, tracks the old `feature/cloud-foundation` branch, and repeatedly fails startup because its `DATABASE_URL` points to the inactive Supabase project named `money market`. Do not restore or repurpose that project: it is a separate data boundary. The active ecosystem Supabase project already contains the RLS-enabled `barkalmo_studio.users`, `projects` and `identity_links` tables, all currently empty. A controlled cutover must back up and verify the intended Code Studio data source, update the API connection through a secure secret-setting process (never expose credentials in Git/chat), align the service branch with the reviewed source, then prove SSO, project CRUD and a real queued runtime job. See `docs/CODE-STUDIO-DATABASE-CUTOVER.md`.
5. **Module routing:** sampled investor/ride aliases returned the generic directory instead of the intended product workspace. Validate every canonical directory link and redirect.
6. **Demonstration content:** sampled Portfolio Builder and Creative Studio pages still expose placeholder/demo content or disclose unfinished capabilities. Do not classify them as launch-ready until persisted customer workflows replace placeholders.
7. **Background services:** sampled logs indicate Cinema generation disabled, AI plan metering unconfigured, and SMS/WhatsApp delivery disabled. Verify every worker/queue and delivery channel with end-to-end evidence.
8. **Connect central account:** prior integration check reported central account not configured. Verify SSO and identity linking in the independent Connect repository.
9. **LMS:** several open PRs are dependent on an isolated schema foundation and operational schema recovery. Do not merge isolated fragments out of dependency order or switch runtime before data mapping and cutover tests.
10. **Investor activity:** do not enable public contributions/investment transactions before compliance, risk disclosures and verified-funds acceptance.

## Existing PR disposition (ecosystem repository)

| PR | Subject | Consolidation disposition |
|---|---|---|
| #178 | Shared Bouncer scanner for Cyber uploads | Candidate for this release after CI recheck, code review and migration rollout plan; not yet merged |
| #167 | Offline Company foundation | Draft, 97 files, 425 commits, dirty merge state; split/rebase and review in smaller logical changes before inclusion |
| #146 | Investor listing admin controls | Separate focused feature; rebase, run checks and include only after review |
| #123 | Creative Studio suite / 38-module acceptance specification | Documentation-only; merge or supersede after checking overlap with this consolidated register |
| #121 | Code Studio installer catalogue | Draft; no actual published installer artifacts or upload/publishing pipeline |
| #120 | Community Hub account session restoration | Recheck CI and runtime; not deployed at baseline |
| #119 | LMS server-side school plan price validation | Dependent on LMS plan workflow; rebase and verify with billing tests |
| #58 | LMS entitlement private-schema source | Depends on PR #55 schema foundation; do not merge alone |
| #57 | LMS operational schema recovery documentation | Required design gate; must be followed by verified schema recovery and cutover tests |
| #56 | LMS central SSO callback/account linking | Dependent on the final LMS identity and schema design; test before activation |
| #55 | LMS isolated schema foundation | Draft and dirty; requires full migration review, backup, dry run and compatibility tests |
| #54 | Code Studio native directory routing | Frontend-only fix; merge only with tests and after runtime/database issue is addressed |
| #53 | Community Hub source and SSO CI checks | CI-only; combine with verified SSO fix rather than treating as production repair |
| #52 | Community Hub SSO test regex | Test-only; reconcile with #53 and current test suite |
| #51 | Unclear one-file patch | Inspect exact diff and purpose; close if obsolete or unrelated |
| #29 | Central SSO identity/role hardening | Rebase and inspect against already-merged broker changes; do not merge stale branch blindly |

Independent Connect PRs must be tracked and merged only in `barkalmo123/barkalmo-connect`; this repository's PR cannot include that source.

## Release gates (all required)

- [ ] Reconcile all 39 master entries with stable IDs, routes, repository/service, owner and audience.
- [ ] For each entry, prove intended route opens the correct module, not a generic fallback.
- [ ] For each module, prove a real customer or staff workflow with persisted data and appropriate authorization.
- [ ] Run unit, integration, security, migration, accessibility and build tests.
- [ ] Verify RLS and service-role boundaries; no direct browser access to private schemas.
- [ ] Verify central SSO, verified identity claims, role assignment, revocation and account linking.
- [ ] Verify all payment callbacks server-side, idempotency, reconciliation, refunds and separate deliverable-unlock authorization.
- [ ] Configure approved prices; never expose a purchasable service with an unset price.
- [ ] Scan uploads before staff access; quarantine on error or non-clean verdict.
- [ ] Verify queues, scheduled jobs, email/push/SMS providers, retries, dead-letter handling and monitoring.
- [ ] Verify backup/restore and recovery for every production datastore and object bucket.
- [ ] Verify mobile/tablet/desktop acceptance and native installers only when signed artifacts exist.
- [ ] Verify observability, uptime alerts, incident response, rate limits and rollback.
- [ ] Confirm customer-facing modules are enabled only when their own gates pass; keep Finance/HR restricted.
- [ ] Record evidence, tested commit SHA, deployment ID, migration IDs, test results and approver for each module.

## Rollout sequence

1. Rebase and classify stale PRs; close duplicates only after their changes are accounted for.
2. Complete shared foundations first: central SSO, module registry, route mapping, payment policy, Bouncer and delivery workers.
3. Complete dependent products in order: LMS schema before LMS runtime; Code Studio database tenancy before runtime acceptance; Connect identity before enabling cross-product SSO.
4. Complete individual customer workflows and provider callbacks.
5. Run staging migrations and end-to-end tests; back up production before approved migrations.
6. Deploy one service at a time, verify health and customer journeys, then enable its module availability.
7. Publish the production-readiness register only after evidence is attached for every module.

**This document coordinates the release; it does not itself implement the listed features or authorize production migrations, billing upgrades, secret changes or a blanket merge.**
