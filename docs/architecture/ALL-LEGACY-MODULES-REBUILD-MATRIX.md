# Legacy Module Rebuild and Completion Matrix

Audit date: 2026-12-04
Destination: barkalmo123/barkalmo-ecosystem
Working branch: architecture/self-contained-ecosystem-modules
Release policy: complete all in-scope modules as one coordinated Ecosystem release. Do not deploy partially migrated modules or remove migration bridges before acceptance tests pass.

## Source-account inventory

The connected source GitHub account barkalmo currently exposes these repositories:

| Source repository | Classification | Current integration state |
|---|---|---|
| barkalmo_community | Community Hub | Source exists under products/community/source. Browser first-party cleanup and central-identity groundwork are in progress. Backend router, Socket.IO, role/RLS integration and workflow verification remain. |
| barkalmo-order-platform | Ordering / Commerce / Rides | Full source-to-target inventory and feature-by-feature reconciliation remain. Existing Ecosystem commerce and ride APIs do not prove parity with every source workflow. |
| lms-school | LMS School | Source exists under products/lms-school/source. Operational schema recovery, embedded server/WebSocket factories, tenant identity and end-to-end portal verification remain. |
| money-market | Investor / Money Market | Full source-to-target inventory and feature-by-feature rebuild remain. The investor upstream proxy is still a migration bridge. |
| barkalmo-careers | Careers | Source exists under products/careers/source. Confirm all workflows and move runtime off the legacy upstream before completion. |
| barkalmo-code-studio | Code Studio | Source exists under products/code-studio/source. Same-origin integration and theme groundwork are committed; build, worker, project, editor and installer smoke tests remain. |
| Barkalmo-database | Database/platform repository, not a user-facing module | Excluded from this module rebuild. Do not merge its database or service boundary into the Ecosystem. |
| barkalmo-database-v1.0 | Legacy database product | Excluded from this module rebuild. Do not import it into the shared Ecosystem database. |

This inventory confirms repository availability and current known integration state. It does not claim all six in-scope modules have been copied or rebuilt. Keep source repositories as read-only references until every feature, asset, migration, environment variable and dependency requirement is reconciled.

## Required coordinated completion set

1. Community Hub
2. Ordering / Commerce / Rides
3. LMS School
4. Money Market / Investor
5. Careers
6. Code Studio

The two database repositories are deliberately excluded. HR remains in its separate database. Family-system components remain excluded.

## Shared implementation contract

- Required application source, static assets, styles, tests, migrations and server-side logic must be checked into this canonical repository.
- Every module uses Ecosystem design tokens, shared navigation, central account/session, account recovery, role-aware access and accessible responsive shell.
- Preserve specialist UI patterns where essential (IDE, school administration, community conversations, finance dashboards), while applying Ecosystem branding and accessibility.
- Use same-origin /digital/<module>/ browser routes and same-origin APIs or module-prefixed API/WebSocket paths.
- Use the existing Ecosystem API, existing runtime worker where required, and the existing three Render services. No module-specific Render service, old host, GitHub raw URL, Pages URL or external account repository may be a production runtime dependency.
- Use the existing Ecosystem Supabase project with explicit schema boundaries, central identity and tenant isolation. No email-only account linking and no broad RLS grants or policies.
- Preserve each module's core workflows and data semantics. A visual shell or static page alone is not a rebuild.
- Add tests for routes, API contracts, authorization, tenant isolation, persistence, uploads/downloads, payments where applicable, and accessibility-critical behavior.
- Pass root build, complete test suite, module tests, preview smoke tests and rollback rehearsal before cutover.

## Module acceptance gates

| Module | Minimum functional acceptance |
|---|---|
| Community Hub | Central sign-in and explicit legacy-profile linking; roles, permissions, groups, membership/grants, direct/group messaging, attachments/scanning, announcements, calls/signalling, notifications, presence, admin settings and PWA scope; sockets attached to the existing API server. |
| Ordering / Commerce / Rides | Customer discovery and ordering, merchant onboarding/portal, catalogue and inventory, checkout, configurable commission and pricing, order lifecycle, fulfilment, payments, customer location, ride booking/driver workflows, admin reporting and notifications. |
| LMS School | School tenant registration and administration, subjects/classes/learners/staff, school-owned fee/payment methods, lessons/resources, homework/submissions, attendance/timetable, exams/questions/attempts/marks, assessment timing/proctoring, subscriptions/entitlements, central login and tenant isolation. |
| Money Market / Investor | Reconcile every source workflow and data model first; preserve supported market/investor research, portfolio/watchlist, transaction/valuation/reporting and admin features actually present in source; central identity, authorization and safe data access; no guessed financial schema. |
| Careers | Public careers pages, vacancy management, applications, candidate accounts/status, CV/document upload and scanning, staff review/workflow, notifications and central administration. |
| Code Studio | Editor/Monaco, project/file CRUD, supported language runtimes, job execution via existing runtime worker, terminal/output, data-analysis workbench, uploads/downloads, central auth/persistence, PWA/desktop installers and in-app updates. |

Acceptance must be feature-by-feature against the source repository. Remove an acceptance item only after the source audit establishes that the feature is not part of the original module.

## Verified blockers and safeguards

- Community is a standalone CommonJS Express/Socket.IO process with its own pool, local JWT/password auth, schema bootstrap and listener. Extract it into injectable factories before mounting in the root API. The actual Community table RLS policies and deployed API database role are not yet proven safe for mounting.
- Community had five existing local profile rows and zero explicit central Supabase user links in the last read-only audit. Do not auto-link by email or create links without proof of control.
- LMS operational tables used by its server were not present in the inspected Ecosystem schema; available migrations are incomplete. Recover exact schema and tenant/data relationships before enabling its backend.
- Code Studio's active browser project store is public.studio_projects with RLS enabled and owner references to auth.users. This does not verify the runtime worker or complete IDE workflows.
- Careers, Ordering/Rides and Money Market still need full source inventories and workflow parity tests.
- Proxy bridges remain for Community, LMS, Careers, Ordering/Rides and Investor/Money Market. Do not remove them until equivalent embedded routes pass end-to-end tests.
- Keep the three current Render services unchanged: Ecosystem API, runtime worker and preview. Do not add module-specific services.
- No production schema, data, secrets, Render configuration or service deployment is changed by this audit.

## Coordinated delivery sequence

1. Complete source inventory and dependency/licence review for all six modules.
2. Reconcile routes, data models, auth, permissions, storage, mail, AI, payments and background jobs against existing Ecosystem adapters.
3. Rebuild or port all missing source and workflows into this repository, using one shared theme and shell.
4. Pass isolated module tests, cross-module integration tests and full root CI.
5. Validate preview against the existing three Render services and shared Supabase project; preserve migration bridges until acceptance is proven.
6. Cut over all six modules together in one reviewed release. Keep PRs draft/unmerged and production unchanged until the user approves the final release.

## Completion status

NOT COMPLETE. This is the source-account inventory and coordinated acceptance contract, not a substitute for remaining source migrations, functional rebuilds, tests or deployment verification.

## Second source/backend audit — 2026-12-04

A direct comparison of the source-account server entry points with the corresponding files in the Ecosystem repository confirms that file presence is not equivalent to a finished rebuild:

| Module | Source server | Ecosystem copy | Byte-for-byte match | Finding |
|---|---:|---:|---|---|
| Careers | 53,055 bytes | 53,063 bytes | No | Small divergence exists; review the diff and reconcile all routes before declaring parity |
| Community | 87,220 bytes | 78,903 bytes | No | Significant divergence; reconcile every backend route and feature before retiring the source reference |
| LMS School | 52,521 bytes | 52,521 bytes | Yes | Backend entry point is copied exactly, but remains a standalone server and must be extracted safely |
| Money Market | 29,054 bytes | 29,054 bytes | Yes | Backend entry point is copied exactly, but still uses a separate service-role Supabase client and local JWT model |
| Ordering / Rides | 38,448 bytes | 39,385 bytes | No | Divergence exists; compare source and target route behavior and preserve target fixes while reconciling features |

### Newly verified legacy runtime risks

**Ordering / Rides**
- The source package uses Express, better-sqlite3, local bcrypt password hashes, local JWTs, local filesystem uploads and SMTP. Its Render manifest provisions a dedicated web service and persistent SQLite disk.
- The source server creates its own SQLite schema and performs ALTER TABLE bootstrapping at process start.
- Its API includes local register/login/profile, menu/catalogue, quote/pricing, orders, rides, payment initiation/verification/webhook, driver assignment, location tracking, delivery lifecycle, withdrawals, finance, approvals, banners, offers and admin configuration.
- It must be translated to Ecosystem central identity, the existing Postgres/Supabase schema and payment/storage adapters. Do not copy the SQLite database or create a new Render service.

**Money Market / Investor**
- The source package uses Express, a standalone Supabase service-role client, local JWT/bcrypt auth, local role checks, Resend and TalkSasa provider calls.
- Its API includes registration/login/password reset, member summaries, checkout, withdrawals, admin users and messages, operations exports, finance summaries/payments, superadmin valuation/settings/roles/audit and consent-based support assistance.
- Its Render manifest expects a separate service and service-role secret. These are not acceptable production dependencies for the embedded module. Rebuild the business workflows on the existing Ecosystem identity, authorization, billing and database boundaries; do not blindly reuse its service-role client or assume its legacy tables exist.

**Careers**
- The source package uses a standalone Express service, its own Supabase service-role and anonymous clients, optional in-memory demo storage, CV/certificate upload and parsing dependencies, and separate mail/SMS settings.
- Its routes include public vacancy browsing, candidate profile, CV/certificate uploads, matching, applications, notifications, staff review, vacancy administration, auto-review/shortlisting, certificates, updates, staff administration, messaging and subscriptions.
- The source Render manifest includes independent Supabase credentials and a separate service URL. The embedded implementation must use Ecosystem central auth and approved shared storage/scanning/mail/AI adapters; demo in-memory mode must not be mistaken for persistent production functionality.

### Integration decision

The source repositories are now confirmed accessible and the six-module release scope is explicit, but three module backends still require full source reconciliation and all six require functional acceptance. In particular, do not mount the legacy server entry points directly into the root ESM API. Extract side-effect-free router/service factories, inject existing Ecosystem adapters, and prove role, tenant, data and lifecycle behavior first.


## Shared theme progress — 2026-12-04

The six module front ends now have a shared-theme implementation path:

- Careers: added `products/careers/source/public/barkalmo-ecosystem-theme.css`, linked it after the existing Careers stylesheet, removed the remote Google Fonts dependency, and changed its Main site navigation to the Ecosystem root.
- Ordering / Rides: added and linked `products/ordering/source/public/barkalmo-ecosystem-theme.css` after the existing inline styles. It maps the module's accent, surface, text, border and status tokens to Ecosystem navy/teal/aqua and adds visible focus and reduced-motion rules. Legacy Barkalmo root links in this entry page now resolve to `/`.
- Money Market: added and linked `products/money-market/source/public/barkalmo-ecosystem-theme.css`, mapped its design tokens to Ecosystem navy/teal/aqua, removed remote Google Fonts dependencies and normalized legacy Barkalmo root links in its entry page.
- Community Hub and LMS School already load their Ecosystem theme stylesheets.
- Code Studio already imports its Ecosystem theme from the application bundle while preserving its specialist dark IDE surface.

Added `test/all-module-ecosystem-theme.test.js` to assert that each of the six module entry points loads/imports a first-party theme and that each theme contains the canonical navy `#12345B`, teal `#087F9A` and aqua `#13A7AA) tokens. It also checks Careers and Money Market no longer require Google Fonts. This is a UI consistency gate, not proof of backend integration or full module completion.

## Latest coordinated continuation — LMS route correctness and CI repairs (2026-12-04)

- LMS browser API requests now select `/digital/lms-school/api` when running under the Ecosystem module directory, while preserving `/api` for its standalone local development mode. This aligns browser requests with the existing same-origin gateway prefix and avoids silently sending authenticated LMS requests to the Ecosystem root API.
- LMS portal document now declares `/digital/lms-school/` as its base URL and resolves the Ecosystem theme stylesheet relative to that directory. This also makes its relative API and SSO callback URLs deterministic when opened from the module path.
- Added a first-party contract test for the LMS API prefix and module-relative resources.
- Corrected the Careers contract test: the old Barkalmo homepage URL is retained only in server-generated Schema.org organization metadata, not in the Careers browser navigation. The test now checks browser links rather than falsely treating SEO metadata as a runtime navigation dependency.
- The Android installer workflow pins command-line tools to avoid relying on the runner's mismatched preinstalled SDK manager. This is awaiting a fresh workflow result.
- The current branch has a new platform test run for these changes; do not describe it as passing until the run completes.
- These are client routing and verification improvements only. They do not restore the missing LMS operational database, mount LMS/Community backend routes, migrate identity records, or switch any production proxy. Existing backend safety gates remain in force.

## Additional first-party API path corrections (2026-12-04)

- Careers now prefixes browser API requests with `/digital/careers` when opened through the Ecosystem directory, while retaining the existing `/api` development behavior. The Careers footer now returns to the Ecosystem root.
- Ordering now prefixes API requests with `/digital/ordering` when opened through the Ecosystem directory.
- Money Market now prefixes API requests and its CSV export endpoint with `/digital/investor-platform` when opened through the Ecosystem directory.
- Added proxy contract coverage for Careers, Ordering, and Money Market API prefixes. These client changes retain the existing upstream bridge; they do not claim the standalone backends have been extracted.
- Code Studio Android workflow now explicitly accepts SDK package licences before package installation; the workflow must be rerun on the latest branch head before Android build readiness can be claimed.

## Live shared-database and installer checkpoint — 2026-12-04

Read-only inspection of the configured Ecosystem Supabase project `vlmcfymcwzgzwwoedeoo` confirms the following current state. Table presence is not equivalent to a completed migration or a successful module runtime.

- **Community Hub:** the `community` schema exists and contains 5 legacy user profiles, 2 groups and related messages/membership/settings tables. The earlier identity audit found 0 of the 5 profiles explicitly linked to central accounts. Keep the standalone backend/proxy isolated until the actual Render database role, RLS policy model and approved explicit account-link process are verified.
- **LMS School:** no operational LMS School schema/tables were returned by the live schema inventory. The separate billing entitlement tables exist under `billing_private`, but they do not replace the missing school/course/class/assessment operational schema. Do not point the portal at empty or invented tables.
- **Code Studio:** `public.studio_projects` exists with RLS enabled, and the legacy `barkalmo_studio` users/projects/identity_links tables also exist but are empty. The browser's central-auth project path and shared runtime gateway are present in source; worker execution and authenticated project save/load still require end-to-end runtime tests.
- **Careers:** `careers_private` contains the central candidate, vacancy, application, interview, assessment, offer, CV and notification tables; inspected rows are currently zero. Root API dispatchers use the Ecosystem pool and central verified identity, and shared CV storage/scanning/AI adapters are composed. The legacy standalone service-role/demo server remains in the source tree and must not be used as the production runtime. Confirm the Careers browser/API route reaches the root gateway rather than the legacy proxy before removing that bridge.
- **Ordering / Commerce / Rides:** central `commerce` and `ride_private` schemas and dispatchers exist, including merchant, storefront, order, payment, commission and ride request tables. The inspected commerce data is largely empty; legacy Ordering SQLite/local-auth records have not been proven migrated. The browser prefix still has an upstream proxy bridge, so do not cut it over until every required storefront, merchant, checkout, payment, order and ride workflow is mapped and smoke-tested.
- **Money Market / Investor:** no dedicated Money Market/Investor operational schema or root API dispatcher was present in the live schema inventory. The legacy source server still uses its own service-role client and local auth. This remains a rebuild, not an embedded runtime.

### Installer workflow adjustment

- Commit `68cce52b698ac039dfb4be0e645cfc752f26124d` removes Code Studio macOS from the installer matrix as requested.
- The same commit changes Android SDK licence acceptance so the expected SIGPIPE from the `yes` producer cannot fail the workflow under `pipefail`. The fresh Android run is still in progress; do not mark Android successful until its job and APK artifact are verified.
- Code Studio Windows and Linux passed on the preceding head. Community Hub Linux passed on the new head; Windows is still running and macOS remains queued. Community macOS has not been excluded.
- On the new head, platform tests, Ecosystem verify/build, unified gateway tests and shared-upload security checks passed.

## Installer scope update — 2026-12-04

The requested validation exclusions are now encoded in the workflow files:

- Code Studio Android installer job removed from `.github/workflows/code-studio-installers.yml`.
- Code Studio macOS remains excluded.
- Code Studio desktop validation is Windows + Linux only.
- Community Hub macOS matrix entry removed from `.github/workflows/community-installers.yml`.
- Community Hub desktop validation is Windows + Linux only.

The workflow edits were committed as:
- `3fa1e056c3c79b5e2fa79136056528c76a94bf86` — Code Studio Android excluded.
- `76972ce45d013afa32fa4696b887b2be2f2ec29b` — Community Hub macOS excluded.

The new workflow run on `76972ce45d013afa32fa4696b887b2be2f2ec29b` is still in progress. It is not yet a verified artifact build for the final reduced matrices. The previous run's Community Hub Linux/Windows artifacts passed; final-head validation must still pass.

## Shared runtime integration audit — 2026-12-04

- Root adapter composition imports central Careers, Commerce, Rides, LMS billing/admin and Code Studio runtime dispatchers. Careers, Commerce/Rides and Code Studio have route registries in the central gateway. This is meaningful shared-backend source integration, but does not mean all legacy frontends are routed to these dispatchers or that legacy records are migrated.
- Careers has a substantial central candidate/recruitment API adapter and CV service. The remaining acceptance work is frontend-to-gateway route verification, administrator capability tests, CV storage/scanning integration tests, notification delivery and a deliberate legacy data import plan.
- Ordering still starts its standalone SQLite/JWT backend in `products/ordering/source/server.js`; do not run or mount this server in the shared API. The root Commerce/Ride APIs are the intended replacement, but parity mapping and data migration remain.
- Money Market still starts a standalone Supabase service-role/JWT backend in `products/money-market/source/server.js`; no dedicated central Money Market dispatcher/schema was found. Keep the old server isolated and design a dedicated least-privilege module schema/API before migrating.
- Code Studio's central runtime dispatcher forwards authenticated jobs to the isolated execution gateway using a server-held token and owner ID. Acceptance still requires verifying the configured worker URL/token, owner-bound GET/DELETE behavior, runtime health, job lifecycle and project persistence from the actual deployed preview.
- LMS has central admin/billing dispatchers, but these are not a substitute for its missing school operational data model. Recover the source schema and tenant relationships before applying a migration or mounting portal routes.
- Community's central identity/authorization adapters remain read-only and unmounted pending verification of the deployed DB role, RLS policy model and explicit mapping workflow.

No live Supabase schema, records, credentials, Render configuration, deployment, proxy cutover or PR merge was changed in this continuation.
## Frontend-to-gateway parity findings — 2026-12-04

- **Careers:** central gateway routes exist at `/api/public/careers/vacancies`, `/api/careers/*` and `/api/admin/careers/*`. The current copied Careers browser still calls its legacy contract (`/api/jobs`, `/api/me`, `/api/applications`, `/api/admin/jobs`, etc.). A simple prefix rewrite would send those requests to unmatched central routes and break the portal. The API alias experiment was reverted before merge; keep the existing bridge until a complete frontend adapter and payload/response compatibility tests are implemented.
- **Ordering/Rides:** central Commerce and Ride dispatchers are available, but the legacy browser contracts and central API contracts have not yet been proven equivalent. Retain the existing proxy while route-by-route request, response, payment and authorization mapping is built.
- **Community Hub:** no central Community route registry is mounted; the frontend's REST and Socket.IO contracts still require a side-effect-free backend extraction and central identity/RLS acceptance.
- **LMS School:** the copied legacy migrations target a separate project and depend on `public.users`/`public.barkalmo_account_links`; they are not safe to apply to the Ecosystem project as-is. Rebuild a tenant-aware schema under the approved shared database boundary after mapping every legacy entity and FK.
- **Money Market:** the legacy app's endpoint and data contracts remain standalone; no central module dispatcher/schema has been implemented. Keep it isolated until a central account-scoped domain model and tests are ready.
- **Code Studio:** the central runtime route is present, but deployment readiness still depends on verified worker credentials/URL and end-to-end owner-scoped job lifecycle and project persistence checks.

No proxy cutover is authorized by these findings. This checkpoint intentionally records why partial path rewrites are unsafe.
## Latest CI poll — 2026-12-04, head 5a6d87b7888abe5dead5fa1051225c4fe0b8a8c6

- Platform test workflow passed: 1,265 tests.
- Ecosystem verify/build was pending at the latest poll.
- Unified gateway tests were queued.
- Shared upload security was in progress.
- Code Studio Windows/Linux installer jobs were queued.
- Community Hub Windows/Linux installer jobs were queued.
- Android and macOS Code Studio jobs and Community Hub macOS are absent from the reduced matrices, as requested.

Installer artifacts and remaining workflow results are not yet verified. This CI pass validates repository tests, not the live six-module runtime cutover.
## Code Studio worker gateway hardening — 2026-12-04

- Root `src/code-studio/runtime-http.js` now normalizes Render's hostname-only service binding to HTTPS before making worker requests.
- Worker origins are rejected if they use insecure remote HTTP, credentials, query strings, fragments or non-root paths. Local HTTP is allowed only for localhost loopback.
- Added tests for hostname-only Render binding and fail-closed handling of unsafe origins. Commit: `031807826bc0787b94c08060dc1cf76f873f5e16` (implementation); `1375e44bcdd3e851032b9adda9c65f046972b65f` (tests).
- The deployed worker's public service URL is `https://barkalmo-runtime-worker-7ce8.onrender.com`; the service runs one instance and keeps job records in process memory. Do not scale horizontally until durable shared job state exists.
- Render service metadata does not expose secret values. Matching `EXECUTION_GATEWAY_TOKEN` and `BARKALMO_EXECUTION_GATEWAY_TOKEN` and the API worker URL remain unverified; no credentials were overwritten and no production restart was triggered.
- Latest tests for commit `1375e44bcdd3e851032b9adda9c65f046972b65f` have been queued. The prior reduced installer run passed Community Hub Windows/Linux; Code Studio Windows/Linux was still building at the latest poll.

## LMS School portal safety finding — 2026-12-04

A deeper inspection of `products/lms-school/source/public/index.html` found that the copied portal still initializes a browser-side demo database with a seeded `admin@school.ke` account and a literal default password, and its current `save` function is a no-op. The login routine compares credentials against this in-memory seed. This is not central authentication, durable storage, or tenant isolation.

Release consequence:
- Treat the current LMS page as a non-production prototype; do not expose it as a working school portal or use the seeded credentials.
- Remove the seeded administrator and browser-only authentication/data store as part of the LMS rebuild.
- Replace them with the central Ecosystem sign-in/session and tenant-scoped API only after the exact operational schema, account mapping and authorization model have been recovered.
- Add tests proving there are no default credentials, no client-side password authority, and that school records are loaded/saved through authenticated tenant-scoped API routes.
- Keep LMS upstream and production routes unchanged until these tests and live preview checks pass.

This is an additional confirmed blocker, not a schema migration or live configuration change.


## LMS authentication finding refined after server/client cross-check — 2026-12-04

The preceding note correctly identified a seeded demo object in the HTML shell, but the subsequent inspection of `products/lms-school/source/public/api.js` and `server.js` shows the production script overrides the inline demo login with authenticated API calls:
- `api.js` restores a session from sessionStorage, loads `/api/state`, and defines login through `POST /api/login`.
- `server.js` verifies passwords against bcrypt hashes and approved records; linked accounts are directed to central Barkalmo sign-in.
- The inline seed and no-op `save` remain misleading fallback code in the page source, but they are not by themselves proof that the live login uses the seeded password.

The confirmed LMS blockers therefore remain the more substantive ones: standalone Express listener, independent Supabase service-role data access, missing operational schema in the Ecosystem project, unresolved route/tenant integration and no verified end-to-end portal runtime. Remove the unused demo seed/fallback to prevent accidental fallback behavior, but do not replace the functioning legacy login until central SSO and tenant API cutover are proven. This clarification supersedes any implication that the live server accepts the hard-coded demo credentials.


## Careers API compatibility audit — 2026-12-04

A direct route inventory of `products/careers/source/public/app.js` against `src/careers/central-careers-adapter.js` confirms that the first-party URL prefix change is not a backend compatibility layer.

### Legacy browser contract still requested by the portal

The copied Careers browser currently requests these legacy endpoint families (some are parameterized):

- Public: `GET /api/jobs`, `GET /api/jobs/:id`, `GET /api/updates`, `POST /api/subscribe`.
- Candidate: `GET /api/me`, `POST/PATCH /api/me`, `GET /api/matches`, `GET/POST /api/applications`, application vote/withdrawal actions, CV upload/list/import/confirmation, certificate operations, notifications and notification-read actions, and AI chat.
- Recruiter/admin: application lists and review/vote actions, vacancy CRUD, auto-review/shortlisting, CV and certificate review, updates, messages/replies, staff administration, and configuration.

### Current central Careers dispatcher contract

The central adapter currently handles the new contract families:

- Public vacancies: `GET /api/public/careers/vacancies` and `GET /api/careers/vacancies`.
- Candidate workspace: `GET /api/careers/me`, `PATCH /api/careers/me/profile`, `POST /api/careers/applications`, application withdrawal, candidate matches and CV list/upload-url/finalize/import/confirm.
- Recruiter/admin: `/api/admin/careers/applications`, `/api/admin/careers/vacancies`, assessments and hire handoffs.

The route sets and payloads are not equivalent. In particular, the central dispatcher does not currently provide the legacy `/api/jobs`, `/api/me`, `/api/matches`, legacy CV/certificate, messaging, staff, subscription or config endpoints. The public vacancy fields also need explicit shape mapping (for example legacy `deadline`/`qualifications` versus central `closing_at`/`requirements`).

### Safe implementation decision

- Do not remove the Careers upstream proxy and do not point the browser directly at the central dispatcher yet.
- Do not add a blind prefix rewrite: it changes the URL but not route semantics, authorization or response shapes.
- Build a tested compatibility layer that maps each retained legacy workflow to an approved central service, or rebuild the browser client against the central contract feature-by-feature.
- Use the central verified account identity for candidate and recruiter actions; do not keep direct browser Supabase sign-up/sign-in as a second identity authority.
- Preserve unsupported features as explicitly unavailable until their central equivalents, data model, storage/scanning and notification flows are implemented. Do not silently fake success.
- Add request/response contract tests for each public, candidate and recruiter route before any proxy cutover.

This audit was read-only. It does not change the database, runtime routing, source data, secrets or deployment configuration.


## Shared database inventory recheck — 2026-12-04

A fresh read-only query against the active Ecosystem Supabase project `vlmcfymcwzgzwwoedeoo` enumerated base tables in the public and module-private schemas. This is a current table-presence check, not a complete schema or runtime authorization test.

### Confirmed present
- `careers_private`: candidate profiles, vacancies, applications, interviews, assessments, offers, CV files/extractions, hire handoffs and notification outbox.
- `community`: users, members, chat groups, messages, direct messages, files, group grants, settings and audit/login tables.
- `commerce`: merchant tenants/memberships, storefronts, catalogue, orders, payment intents, payment attempts, commissions, refunds, fulfilment/shipping, payout and reconciliation tables.
- `ride_private`: driver profiles, ride requests/events, notifications and driver audit events.
- `identity_private`: accounts, external identities, SSO authorization codes, provider assertions, invitations and revoked-session records.
- `billing_private`: service pricing, payment provider settings/accounts/audit, platform payment intents/settlements/fee rules and LMS subscription/entitlement tables.
- `public`: Code Studio `studio_projects` plus company public team/social-link tables.

### Still absent from this inventory
- No `lms_school_private` operational tables and no operational LMS tables in `public`. The only LMS-named tables found are billing/entitlement records in `billing_private`.
- No dedicated Money Market / Investor operational schema or tables.
- No HR tables were inspected or moved as part of this module inventory; HR remains separately bounded.

### What this does and does not prove
- The presence of Commerce, Rides and Careers tables does not prove that legacy module records have been migrated or that every route is wired to them.
- The presence of Community tables does not prove the Render API database role has the required grants or that row-level policies safely permit intended access. Keep Community route/socket mounting blocked until that is verified.
- The `studio_projects` table presence does not prove Code Studio's worker job state or full editor workflow is production-ready.
- The LMS billing tables do not replace the missing school, membership, course, class, attendance, assessment and other operational data model.
- The Money Market frontend must not be switched to an invented schema. Its operational data model and authorization boundary must be designed and tested before migration.

This check was read-only: no DDL, DML, grants, RLS policies, secrets or service configuration were changed.


## LMS School directory and build-path verification — 2026-12-04

A further source-level check traced the public URL through the actual production server and build configuration.

### Current request path
- `src/platform/server.js` evaluates `modulePathProxy.handleRequest(req,res)` before `resolveStaticModulePath()` and `serveStaticFrontend()`.
- `src/platform/module-path-proxy.js` maps `/digital/lms-school/*` to `BARKALMO_MODULE_LMS_SCHOOL_UPSTREAM`. If that setting is absent, the request returns a deliberate 503; it does not fall through to a local LMS portal.
- `src/platform/static-module-paths.js` has no native `/digital/lms-school` alias.
- Root `vite.config.js` does not include the LMS School portal HTML as a build input. The source portal exists under `products/lms-school/source/public/index.html`, but that source location alone does not make it part of the root `dist` output.

### Why a quick alias is unsafe
Adding an LMS entry alias now would point the static server at a file that the root build does not currently emit. Even if the HTML were copied, its browser API calls require the LMS operational backend, and the live shared database inventory still has no LMS school operational schema. A static-page alias would therefore risk replacing a clear 503 with a misleading 404 or a portal that renders but cannot authenticate or load school data.

### Safe implementation sequence
1. Bundle the LMS portal and all required public assets into the root build under a stable `dist/lms-school/` path; add build-output assertions.
2. Replace legacy LMS API calls with a complete central API contract, including login/session restoration, school tenant selection, memberships, student/staff workflows, billing and assessment paths.
3. Recover and review the exact operational schema and tenant relationships; do not infer missing columns or seed production records.
4. Mount the backend as a side-effect-free router using the root API server, shared pool and central identity, with lifecycle-managed WebSocket support.
5. Add integration tests for `/digital/lms-school/`, deep links, static assets, API requests, SSO callback and tenant isolation before removing the legacy upstream fallback.

Until these checks pass, retain the current fail-closed proxy behavior. Do not add a static alias or remove the existing LMS upstream configuration as a cosmetic 404 fix.


## LMS School build packaging progress — 2026-12-04

- Added a Vite build plugin that copies `products/lms-school/source/public/` into `dist/lms-school/` after the root bundle is emitted.
- Added `scripts/verify-lms-school-assets.js` and wired it into the root `npm run build` command. It checks that the portal entry exists and that local `src`/`href` references in the entry document resolve inside the packaged directory.
- This closes the identified missing-static-assets build step, subject to a successful CI/build run on the resulting commit.
- The `/digital/lms-school` route remains on its fail-closed legacy upstream proxy. It has not been switched to the static bundle: the proxy runs before static path resolution, and the operational LMS API/schema, central login and tenant workflows are not yet ready.
- No LMS alias was added, no API route was mounted, and no database migration or production change was performed.


## LMS School local fallback authentication hardening — 2026-12-04

- Removed the hard-coded local demo administrator from the portal's inline seed state (`admin@school.ke` / `admin123`).
- Replaced the inline fallback login function with a fail-closed message. The actual API-backed login function remains supplied by `api.js`; if that script fails to load, the page no longer accepts the local demo credential.
- Added a regression test asserting that the seeded credential is absent, the fallback user list is empty, and local fallback login is disabled.
- This is a source-level security hardening change. It does not repair the missing operational LMS schema, mount the LMS API in the root server, or prove live login. Existing school accounts/data were not modified.


## LMS School local fallback registration hardening — 2026-12-04

- Disabled the inline local registration fallback as well as the previously removed local login fallback. The API-backed `register` implementation in `api.js` replaces the disabled inline function when the backend script loads.
- Extended `test/lms-school-security.test.js` to assert that local fallback registration cannot push users into the inline in-memory state.
- The actual registration workflow still depends on the legacy LMS API endpoint and its database. This change prevents a failed/missing API script from appearing to register a user successfully; it does not migrate registration into the central API.


## LMS School schema recovery and CI correction — 2026-12-04

- Recovered and reviewed all four SQL migrations under `products/lms-school/source/migrations/`. They provide tenant, membership, academic, student/staff, attendance, assessment/result, invoice/payment, account-link, entitlement and preview foundations, but do not form a complete schema dump for all legacy portal/server tables.
- Identified overlapping SSO mapping migrations and missing legacy application tables/API contract coverage. No shared-database migration or data movement is authorized by this audit.
- Recorded detailed findings and the safe integration sequence in `docs/architecture/LMS-SCHOOL-SCHEMA-RECOVERY.md`.
- CI run `47354906799` failed before test execution because `scripts/verify-lms-school-assets.js` contained an incorrectly escaped regular expression. Corrected in commit `9fce4043d917bab9c834188d841c10e50b06a921`; awaiting a new successful workflow result.
- The central LMS admin/billing dispatchers do not replace the portal's full legacy API contract. The upstream remains fail-closed until operational routes, tenant isolation, identity mapping and end-to-end acceptance tests are complete.

## Money Market / Investor API and identity parity audit — 2026-12-04

A direct read of the copied browser client `products/money-market/source/public/js/app.js` and standalone `products/money-market/source/server.js` confirms that this module is still a separate application, not a first-party Ecosystem backend.

### Browser workflows and legacy API families

The browser client calls the following same-origin API families:

- Public/contact and account: `/public`, `/contact`, `/register`, `/login`, `/forgot`, `/reset`, `/me`, `/me/summary`.
- Investing/transactions: `/checkout`, `/withdrawals`.
- User assistance: `/me/assist`, `/me/assist/:id`, `/me/assist/:id/revoke`.
- Administration: `/admin/stats`, `/admin/users`, `/admin/users/:id`, user status/unlock, withdrawal decisions, messages and logo upload.
- Operations/finance: `/ops/payments`, `/ops/withdrawals`, `/ops/export/:type`, `/finance/summary`, finance withdrawal payment.
- Superadmin: valuation, settings, user roles, audit and user portal/assistance actions.

The standalone server implements these route families and also owns a Paystack webhook. The browser code uses its own API client and does not use Supabase Auth's `signInWithPassword` or `signUp` as its identity provider.

### Confirmed integration boundary

- The module's standalone server owns local login/registration/password-reset and role checks; this is a second identity authority.
- The server was copied byte-identically from the source module and still depends on its separate service-role/data-access assumptions.
- The live Ecosystem database inventory has no dedicated Money Market/Investor operational schema, and the root dispatcher search found no Money Market route family.
- Therefore, same-origin URLs and Ecosystem styling do not make this module centrally authenticated, tenant-safe or functionally integrated.
- Investment balances, checkout, withdrawals, payment webhooks, finance actions, valuation/settings and superadmin actions are high-impact workflows. Do not route them into an unrelated Commerce/Rides schema or create superficial endpoint aliases.

### Required rebuild sequence

1. Define the product's legal/business operating model and approved account, ledger, investment, payment, withdrawal, fee, audit and reconciliation entities.
2. Design a dedicated module-private schema with explicit account ownership, immutable ledger entries, idempotency keys, transaction boundaries, reconciliation and tenant/user isolation.
3. Map every route above to a central principal, permission, request/response contract and repository operation.
4. Replace local credentials and role authority with Ecosystem central sessions and centrally managed roles; retain account-link reconciliation as an explicit migration.
5. Implement provider webhook signature verification, idempotent payment posting, withdrawal approval/payment controls, audit trails and export authorization.
6. Add ledger invariants, replay/idempotency, cross-account isolation, permission escalation, payment webhook and withdrawal lifecycle tests before any route cutover.

No schema, balances, transactions, credentials, webhooks or Render configuration were changed by this audit. The legacy module remains isolated; its financial workflows must not be exposed as live Ecosystem services until the ledger and authorization model are reviewed and tested.

## Careers frontend-to-central API parity audit — 2026-12-04

A direct comparison of `products/careers/source/public/app.js`, the central gateway route registry, the central Careers dispatcher and `src/platform/module-path-proxy.js` confirms that the Careers UI is not yet switched to the central backend.

### Existing frontend contract

The copied browser application expects the legacy `/api` contract, including:

- Public: `/api/config`, `/api/jobs`, `/api/jobs/:id`, `/api/updates`, `/api/subscribe`.
- Candidate: `/api/me`, `/api/matches`, `/api/applications`, `/api/cv`, profile and CV operations, notifications and AI chat.
- Recruiter/admin: `/api/admin/applications`, `/api/admin/jobs`, application stage/vote/delete, CV and certificate review, interviews, updates, inbox/replies, team management and AI chat.

The browser's sign-in currently creates or restores a Supabase Auth session, then calls the legacy `/api/me` endpoint and passes the Supabase access token as a bearer token. It expects legacy response wrappers such as `{profile}`, `{jobs}`, `{applications}`, `{certs}` and `{updates}`.

### Central contract currently present

The central route registry exposes:
- Public vacancies: `GET /api/public/careers/vacancies`.
- Candidate routes under `/api/careers`: workspace, profile, matches, vacancy listing, applications, withdrawal and CV extraction/import/confirmation.
- Recruiter routes under `/api/admin/careers`: applications, vacancy draft generation/edit/approval, stage transitions, interviews, assessments, offers and hire handoff.

The central dispatcher uses the verified Ecosystem identity and a CSRF/origin check. The central adapter also contains a separate dispatcher with some additional direct SQL admin routes, but it does not implement the complete legacy UI contract.

### Concrete blockers

1. **Route mismatch:** the frontend calls `/api/jobs` and `/api/admin/jobs`; central routes use `/api/careers/vacancies`, `/api/public/careers/vacancies` and approved HR-backed vacancy drafts.
2. **Payload/response mismatch:** central routes return `{data}`; the copied UI expects legacy wrappers and legacy field names.
3. **Auth mismatch:** the frontend uses Supabase access tokens directly and expects `/api/me`; the central dispatcher expects the verified gateway principal and central account identity. The standalone legacy server also retains local JWT/password auth paths.
4. **Workflow mismatch:** certificates, team management, inbox/replies, candidate notifications, old panel votes and arbitrary free-text vacancy CRUD do not have proven equivalent central handlers. These must be mapped to approved capabilities or explicitly redesigned; do not expose old local-role operations.
5. **Route ownership:** `module-path-proxy.js` still has a `BARKALMO_MODULE_CAREERS_UPSTREAM` mapping. The old upstream must remain fail-closed until the first-party frontend and API pass end-to-end acceptance tests; removing it prematurely would break current routes.

### Safe compatibility implementation plan

- Build a typed first-party Careers client using the central gateway contract and central session lifecycle.
- Add a deliberate translation layer for supported response fields, dates, status names and request bodies; never silently rewrite URL prefixes.
- Replace legacy admin free-text vacancy creation with HR requisition/position-backed drafts and approval.
- Rebuild missing recruiter operations as central services with capability checks, audit and notification outbox integration, or remove the unsupported UI affordances until implemented.
- Add route-by-route contract tests for public vacancy browsing, candidate registration/session restore, profile/CV consent and extraction, application submission/withdrawal, recruiter stage changes, interviews, assessments, offers and HR hire handoff.
- Only after browser-to-API tests pass on the preview branch should the Careers upstream proxy be removed.

No authentication provider, route proxy, database, existing application data or live deployment was changed by this audit.

## Ordering / Rides frontend-to-central API parity audit — 2026-12-04

The copied Ordering browser and standalone server were compared with the central Commerce and Ride gateway registries and dispatchers.

### Legacy Ordering API surface observed

The Ordering client still expects its standalone API, including:
- Session/profile/configuration: `/me`, `/me/settings`, `/config`, `/me/avatar`.
- Public catalogue: `/banners`, `/menu`, `/offers`, `/items`.
- Customer order lifecycle: `/orders`, `/orders/:id/pay`, `/track`, `/location`, `/customer`, `/payment-status`, `/cancel`, `/refund-request`, `/messages`.
- Driver workflow: `/drivers`, `/orders/:id/driver`, `/depart`, `/deliver`, `/assign`, `/prep`.
- Operations and finance: `/finance/payments`, `/withdrawals`, `/payment-requests`, `/approvals`, exports and manual payout decisions.
- Administrative catalogue and promotion management, user approval and account operations.

The standalone server retains its own local session and backend assumptions. The browser also calls public OpenStreetMap geocoding and Paystack directly for parts of its old flow.

### Central APIs found

- Central Commerce dispatcher is scoped to `business-eshops` and provides first-party checkout/order/payment-option, manual payment receipt, published review and merchant review operations, plus customer commerce APIs through separate dispatchers.
- Central Ride gateway registry exposes `/api/rides`, `/api/ride-notifications` and `/api/admin/rides` with central authentication and capability policy. Ride booking and driver dispatchers are composed in the platform adapters.
- The module path proxy still maps both `ordering` and `rides` to `BARKALMO_MODULE_ORDERING_UPSTREAM`.

### Remaining parity gap

The existing central Commerce API is not a drop-in implementation of the Ordering backend. The legacy module includes food/menu catalogue, driver dispatch, preparation, live location, customer support, refunds, operations and finance flows that are not proven to exist in the current central Commerce dispatcher. Likewise, a central Ride route registry alone does not prove the old ride UI's response contract or lifecycle parity.

Do not rewrite the proxy or route every legacy request to Commerce or Ride by prefix. Doing so would misroute unrelated workflows and could expose local-auth operations through the central gateway.

### Required cutover gates

1. Split the old Ordering product surface into tenant-owned eShop/catalogue, food ordering, and driver/delivery capabilities; decide which are retained as products and which are retired.
2. Map each legacy route to a central route, request schema, response schema, central principal, permission, tenant scope and audit event.
3. Keep customer payment initiation and provider callbacks idempotent and tied to the correct merchant/order; do not allow the browser to mark orders paid.
4. Rebuild driver assignment, location, preparation, delivery, cancellation/refund and customer message flows with explicit state transitions and authorization.
5. Add end-to-end contract tests for customer checkout/payment, merchant fulfilment, driver lifecycle, admin operations and cross-tenant object access.
6. Retain the legacy upstream only as an isolated fallback until all supported workflows pass; then retire it through a separately approved cutover.

No legacy routes were redirected, no payment integration was changed, and no live data or deployment was modified during this audit.



## Careers first-party public vacancy bridge — 2026-12-04

A limited first-party public vacancy bridge has now been added on this draft branch:
- The central gateway exposes unauthenticated GET /api/jobs and GET /api/jobs/:id compatibility routes.
- Both routes read only published, non-expired vacancies from careers_private.vacancies.
- Responses translate central requirements.items and closing_at into the legacy public page's qualifications and deadline fields.
- The copied Careers browser client sends only public vacancy list/detail calls directly to the first-party root gateway; its other legacy endpoints remain on the previous path until individually migrated.
- Contract tests cover list, detail, missing-vacancy behavior and browser routing.

This does not complete candidate auth, application submission, recruiter operations, certificates, inbox, notifications or full browser-to-API integration. Keep the Careers upstream mapping until those workflows pass end-to-end tests. No database migration, data copy, proxy removal, Render change or production deployment was performed.


## Legacy database access recovered — 2026-12-04

The earlier blocker stating that LMS and Money Market legacy schemas could not be inspected has been resolved. The primary Supabase account connection exposes both legacy projects, and both were inspected using read-only catalog queries:

- **LMS legacy project:** 52 public tables. The operational catalog includes the original portal's users/settings/activity log, academic records, attendance, exams/proctoring, legacy Careers tables, multi-tenant schools/memberships, tenant-owned payment methods, invoices/payment records, entitlement mirror, central-account links and time-limited preview credentials. The project has RLS enabled across the inspected tables, but only two public SELECT policies were found (published jobs and published updates); all other tables have no policies. Six activity-log rows and one Careers profile row were observed; the school and academic tenant tables were empty. The live functions include school payment confirmation and monotonic LMS entitlement sync, both SECURITY DEFINER and requiring a new target privilege/search-path review.
- **Money Market legacy project:** 8 public tables: users (3 rows), investments (0), withdrawals (0), reset_codes (0), messages (0), audit_log (2), settings (5), and assist_grants (0). The unique Paystack investment reference and user uniqueness indexes were confirmed. The exact live `request_withdrawal(p_user uuid, p_inv uuid, p_amt numeric)` function was recovered; it locks the paid investment, enforces the three-day activation delay and minimum withdrawal, computes the daily Nairobi-time limit and available value, reserves the amount and inserts a pending withdrawal atomically. All eight tables have RLS enabled but zero policies; the legacy server relies on a service-role client.
- No legacy rows were copied, no production schema or policy was changed, and no credentials were read or modified.

Detailed findings are recorded in:
- `docs/architecture/LMS-SCHOOL-SCHEMA-RECOVERY.md`
- `docs/architecture/MONEY-MARKET-SCHEMA-RECOVERY.md`

This resolves the **schema discovery** gate, not the backend migration or data cutover gates. The next implementation step is to build reviewed private-schema migration drafts and central-auth adapters from these verified catalogs, with explicit preservation of the legacy data and financial invariants. Do not replay the legacy `public` migrations or enable the old service-role clients in the Ecosystem runtime.
