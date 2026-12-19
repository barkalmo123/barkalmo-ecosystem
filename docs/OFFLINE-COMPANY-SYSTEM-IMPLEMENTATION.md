# Barkalmo Offline Company System — implementation plan

## Product intent

A secure offline-first company operations workspace connected to the entire Barkalmo ecosystem. It must remain a distinct product with controlled interfaces to shared services, not a monolithic rewrite or duplicate HR store.

## Existing ecosystem contracts to reuse

- Central Barkalmo account, Supabase Auth PKCE and server-verified identity.
- Ecosystem API gateway, product SSO, role/capability resolution and department scoping.
- Dedicated Barkalmo HR API and HR Supabase project as the authoritative source for employee and organizational records.
- Shared audit/security service and append-only audit trail.
- Shared notification outbox and configured Resend delivery.
- Existing account administration, organization, employee, department, team operations and employee self-service foundations.
- Existing product registry and private module routing.

No browser connection to Supabase is permitted. The browser must call the authenticated ecosystem API. HR repositories must use only the dedicated HR connection; the ecosystem database is not an HR fallback.

## Release phases

### Phase 0 — accepted boundary and inventory

- Record the product/data boundary in ADR-0024.
- Inventory existing gateway, SSO, HR adapters, RBAC, audit and notification contracts before wiring the module.
- Keep the catalogue status as planned until a runnable module foundation and tests exist.

### Phase 1 — private installable shell

- Add a private first-party route at /digital/offline-company/.
- Build a responsive application shell with an installable web app manifest, service worker, offline status, cache status and clear offline/online mode indicators.
- Reuse the ecosystem account session and server-side authorization; never implement a parallel login.
- Add a device-scoped, versioned IndexedDB cache with explicit allowlist and size/expiry controls.
- Cache only non-sensitive, published reference material. Initial cache is read-only.
- Do not cache employee personal records, compensation, payroll, payslips, documents, attendance, leave, disciplinary, financial, payment, account or security data.
- On sign-out, account switch, device revocation, cache schema change or expiry, purge the relevant local cache.
- Do not queue or replay writes in Phase 1.

### Phase 2 — authenticated read-only ecosystem integrations

- Read the minimum required non-sensitive company reference data from approved API endpoints.
- Use server-verified account identity, permission and department scope for every request.
- Integrate HR only through its dedicated API; the HR database remains authoritative.
- Add safe read-only views for published company policies, procedures, approved department reference material and operational notices, only where their classification permits offline access.
- Add freshness timestamps, source/version metadata and stale-data warnings.

### Phase 3 — governed synchronization

- Design a sync protocol only after Phase 1 and Phase 2 security review.
- Every future command must be explicitly allowlisted, scoped, versioned, idempotent, expiring and audited.
- Server rechecks user status, device status, role, department scope and current policy when processing a command.
- Conflicts must be surfaced for review; never silently last-write-wins authoritative HR data.
- Do not enable offline writes to HR records, attendance, leave, payroll, finance, payments or employee lifecycle without a separate approved design and explicit authorization.

### Phase 4 — platform clients and release

- PWA install and device compatibility tests first.
- Evaluate Android, Windows, macOS and Linux packaged clients after the web workflow and sync contract pass.
- Keep package versions aligned with web releases; provide correct platform downloads only after signed build artifacts and update channels exist.
- Production release requires security review, offline/online transition tests, account/device revocation tests, data-purge tests, API authorization tests, accessibility checks, backup/rollback plan and verified deployment.

## Initial acceptance criteria

- Unauthorized accounts receive no module content or API data.
- Offline mode exposes only previously synchronized allowlisted non-sensitive reference content.
- No sensitive HR, financial, account or security data is written to browser caches or service-worker caches.
- No access token, database URL, service-role key or provider secret is stored in IndexedDB, Cache Storage, localStorage or a service-worker cache.
- Account sign-out and account switch purge account-scoped data.
- Cache expiry and policy revocation are enforced.
- Online API requests use central identity and server-verified permissions.
- HR information comes only from the dedicated HR API and database.
- Offline mode is visibly read-only; no hidden write queue exists.
- Tests cover service-worker cache policy, allowlist enforcement, account isolation, expiry, purge and online authorization.

## Explicitly out of scope for the first release

- Offline payroll, payslips, compensation, finance, payment initiation or payment reconciliation.
- Offline employee document storage, private contact details or identity records.
- Offline attendance, leave, disciplinary or employee lifecycle changes.
- Direct browser-to-Supabase access.
- Connection to the experimental Barkalmo Database project.
- Unreviewed background writes or automatic conflict resolution.
- Claims of production readiness before verified deployment and acceptance testing.
