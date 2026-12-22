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
