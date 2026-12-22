# Ecosystem Intelligence & Module Availability

## Purpose
A centralized back-office workspace inside the Barkalmo Superadmin Control Centre. It is a reporting and control plane, not a replacement for each product's operational database. Product modules retain ownership of their records and expose only approved, privacy-minimized analytics.

## Workspaces
### Ecosystem Intelligence & Reports
- Cross-module executive overview and module-by-module drill-down.
- Sales, gross/net revenue, refunds, orders, average order value, conversion, active customers, retention, subscriptions, service usage, costs, margin, workforce productivity, SLA and operational health where a module supplies authoritative data.
- Daily, monthly, yearly and custom date ranges; module, metric, department, currency, channel, status and text filters.
- Trend comparisons and projections. Projections require sufficient historical periods and must be labelled as estimates with methodology and fit information.
- Search, pagination, print, CSV export and print-to-PDF. Every report records generation time, filter scope, source coverage, freshness and quality.
- Auto-refresh with a visible next-refresh countdown; manual refresh and stale-source warnings.
- Deep links to a module's existing analytics/performance workspace, gated by the same central capabilities and product-level authorization.

### Module Availability Control
Superadmin controls every registered public module with four states:
| State | Public visitor | Authorized administrator |
|---|---|---|
| Public | Full public experience | Full permitted workspace |
| Preview | Approved preview experience | Full permitted workspace |
| Admin only | Interactive unavailable/maintenance page | Full permitted workspace |
| Off | Interactive unavailable/maintenance page | Denied unless an explicit protected break-glass policy is added |

A scheduled return time is optional. When set, denied visitors see a live countdown and the configured return time/time zone. Reaching zero does not silently override a still-active access policy; the page changes to an availability-review state until Superadmin re-enables the module.

## Data contract and accuracy
The initial privacy-minimized metric contract requires module ID, source ID, metric key, value, observation timestamp, quality status, and optional currency/dimensions. Product adapters must aggregate inside their own data boundary before publishing. Raw names, emails, phone numbers, message bodies, credentials and payment secrets are prohibited.
- Revenue is reported separately by currency; no cross-currency sum without a recorded FX source, rate and valuation timestamp.
- Orders, refunds, successful payments and settled payouts are separate measures.
- Unique customers are distinct-count measures and must not be added across modules as if disjoint.
- Missing adapters produce "not connected / unavailable", never zero.
- Incomplete or estimated facts remain visibly labelled; projections never masquerade as actuals.

## Authority model
- Global Superadmin: full cross-ecosystem access and module availability control.
- Data Analytics Team: explicitly assigned read, analyze, report and export capabilities, optionally scoped to selected modules/departments and data categories.
- Module authorities: access only to their authorized module(s), fields and operational dimensions.
- Sensitive personal, compensation, financial-account and message-content data remain behind existing specialized permissions; analytics access does not imply access to raw records.
All exports and control changes require audit records. Backend authorization is authoritative; hiding UI links is not security.

## Delivery sequence
1. Establish analytics fact schema, source registry, provenance/freshness, and module capability catalogue.
2. Add secure API aggregation, scoped authorization, report generation and module-specific adapters.
3. Add analytics UI, live refresh/countdown, search/filter/drill-down, print and export.
4. Add persistent module availability policies and enforce them at static-page, API and product-proxy boundaries.
5. Add the maintenance/unavailable page and Superadmin controls, audit, tests and end-to-end verification.
6. Connect each module's existing analytics endpoints/adapters incrementally and display coverage gaps.

The first code layer contains deterministic contracts and tests only. It does not claim that every module's sales or customer data is already connected.


## Assigned analytics workspace permissions
Ecosystem Intelligence is not granted to employees by default. Superadmin explicitly assigns capabilities to individual staff accounts or approved Data Analytics Team roles through the existing central roles/workspace assignment process. Department membership alone does not grant access. Capabilities are separate for read, analyze, export, upload, review and access administration; upload permission never implies review/approval permission. Each grant is scoped to approved module IDs and department IDs. Backend handlers must call the shared analytics access policy using identity, capabilities and scopes resolved from trusted server-side access records; never trust client-supplied roles, module lists or scopes. Superadmin receives cross-ecosystem access. Revocation must take effect on subsequent requests and be audit logged.

## Authenticated reporting API foundation

The central Control Centre navigation now includes the Ecosystem Intelligence workspace only when the account has `analytics:ecosystem:read`. Its gateway contract is authenticated and requires that capability. The report endpoint is `GET /v1/admin/analytics/report`; CSV/JSON downloads use `GET /v1/admin/analytics/export`. Export authorization is checked separately from read authorization.

The analytics service resolves the actor from trusted account, role, department and module-scope adapters. It never accepts capabilities or scope from request parameters. Non-Superadmin report and export requests are restricted to the actor's assigned modules and departments; facts without the assigned department dimension are excluded. Superadmin scope is global. The source loader is injected so each module can provide approved, privacy-minimized facts; absent or malformed adapters fail closed rather than presenting fabricated zeroes.

The gateway route and dispatcher mapping, HTTP handler, service, and focused tests are included in this PR. Production activation still requires wiring the `ecosystemAnalytics` dispatcher into the application's existing dispatcher composition and supplying trusted module-scope and real module fact-loader adapters. Until that wiring is complete, the workspace is a foundation and not a live production analytics feed.

## Runtime, module scopes and dashboard

The platform adapter composition now wires the analytics actor resolver, PostgreSQL fact loader, report/export service and HTTP dispatcher into the existing `ecosystemAnalytics` dispatcher key. The gateway route is registered in the same central route registry and the new reporting page is included in the Vite multi-page production build.

The central Roles & Permissions workspace now exposes the six analytics capabilities and a module-scope selector. Module scopes are stored against roles in `access_private.role_module_scopes`; the trusted resolver derives them from active role assignments and active module catalogue entries. Delegated role managers cannot grant modules outside their own module scope. Analytics roles require at least one module scope, and normal department scope remains required as a separate employee boundary.

A first set of PostgreSQL readers supplies privacy-minimized aggregates for Business eShop, Academy, Barkalmo AI usage, Code Studio cloud projects, Community Hub, Careers, Professional Services, Cyber Services, Ride Services, Investor Platform, Website Builder and Cinema Studio. Code Studio reads only the central owner-isolated `public.studio_projects` table; Community Hub reads aggregate counts and timestamps only, never message bodies, profile identifiers, login identifiers, user agents, passwords or file bytes. Barkalmo Connect now has a separately deployed, bearer-token-protected aggregate analytics endpoint and a central HTTPS adapter. It remains unavailable until the same high-entropy service token is configured on both services and both changes are deployed. Failed source queries are marked unavailable and never converted to fabricated zeroes. Revenue remains currency-separated. These readers are initial operational measures, not yet a complete inventory of every business KPI.

The new central workspace page provides daily/monthly/yearly filters, date range and module selection, KPI cards, SVG trend and module charts, source coverage, projections, metric detail tables, CSV/JSON export, print and configurable auto-refresh. The server still checks export permission independently of report-read permission.

## Database migration prerequisite

Before deploying this branch, apply `supabase/migrations/20261222103000_ecosystem_analytics_access_scopes.sql` to the ecosystem Supabase project. It registers the analytics capabilities, seeds the module catalogue, creates role-to-module scopes, grants the private tables only to the `barkalmo_backend` role and assigns the capabilities to the system Superadmin role. The migration is committed in this PR but has not been applied to the live database. Until it is applied, analytics role listing and module-scope resolution will fail closed because the new private scope tables do not yet exist.

The module readers and dashboard are wired in code but remain unverified against a deployed runtime. No live deployment or database mutation has been performed.

Additional first-stage readers now cover Company Finance paid ledger aggregates, HR employee creation counts by department, and LMS School creation/activation counts. HR and Finance source queries enforce assigned department IDs in SQL; non-Superadmin requests cannot use those department-scoped facts outside their assignments. Date bounds are also pushed into the source queries, including an inclusive end-of-day boundary for date-only filters. Barkalmo AI committed and adjusted usage are reported as separate metrics.

## Revised-analysis submission and review

The reporting workspace now has a separate revised-analysis submission workflow. It accepts CSV, XLSX, JSON and PDF files up to 8 MiB. Upload initialization creates a short-lived presigned PUT URL into the private `analytics-submissions/` object prefix. Finalization verifies object size and content type, checks file signatures/content where applicable, calculates SHA-256, and submits the bytes to the configured Bouncer malware scanner. Files that fail validation or scanning are quarantined and removed from object storage; clean files enter `pending_review`.

Submission metadata, scan results, review decisions and download events are recorded in the private `analytics_private.analysis_submissions` and append-only `analysis_submission_events` tables. Upload, review and module/department scopes are checked server-side. The uploader cannot review their own submission. Only an independent reviewer with the review capability can approve or reject a clean pending submission. Approved uploads remain separate from live analytics facts; approval does not silently overwrite source data.

The submission workflow reuses the existing private S3-compatible bucket and Bouncer scanner when configured. The upload controls are hidden when the required storage/scanner services are unavailable. Apply both analytics migrations in timestamp order before deploying this branch:
- `20261222103000_ecosystem_analytics_access_scopes.sql`
- `20261222120000_analytics_analysis_submissions.sql`

Neither migration has been applied to the live database, and no deployment has been performed.

## Central module availability enforcement

The Superadmin Control Centre now includes a Public Module Availability page. Each registered module has a persisted mode: `public`, `preview`, `admin_only` or `off`. The Superadmin-only capability `admin:module-availability:manage` is deliberately non-assignable to delegated roles. Policy updates use optimistic version checks and append before/after audit events.

The gateway maps module-owned dispatchers to their module policy. Static module entry paths and legacy module API proxies are checked too. Public mode permits normal access; Preview permits read-only GET/HEAD operations; Admin only permits Superadmin access; Off denies module access. The central Control Centre remains reachable to restore service availability.

Denied visitors are redirected to the interactive maintenance page. It polls the public status endpoint, shows the Superadmin message and scheduled countdown, and returns visitors to the original page when the module is explicitly re-enabled. Reaching the scheduled return time does not change the stored mode or automatically reopen the module. Code Studio is registered as its own availability module, separate from Barkalmo AI.

Apply the migrations in timestamp order before deployment:
- `20261222103000_ecosystem_analytics_access_scopes.sql`
- `20261222120000_analytics_analysis_submissions.sql`
- `20261222130000_module_availability_control.sql`

The availability table is seeded to `public` for every active module at migration time. No migrations have been applied to the live Supabase project, and no deployment has been performed.

## Employee workspace entry

The general employee workspace now displays an Ecosystem Intelligence tile only when the trusted account resolver confirms the explicit `analytics:ecosystem:read` grant. The employee's role name or department membership alone is insufficient. The same module/department scopes are enforced by the report and export services, and upload/review controls remain separately permission-gated. Superadmins continue to enter the central Control Centre.

## Current source coverage

The current PostgreSQL reader registry covers 15 of the 16 registered modules. Community Hub and Code Studio now have aggregate readers based on the verified shared Ecosystem database schemas. Barkalmo Connect is the only remaining source awaiting activation because its operational records live in a separate database. A dedicated HTTPS endpoint now returns aggregate counts only and requires a constant-time checked bearer token; no cross-database credentials or direct private-database access have been introduced. Configure the same high-entropy token as `CONNECT_ECOSYSTEM_ANALYTICS_TOKEN` on Connect and `BARKALMO_CONNECT_ANALYTICS_TOKEN` on the Ecosystem API. Until both services are configured and deployed, its report coverage remains unavailable rather than showing zero activity.
