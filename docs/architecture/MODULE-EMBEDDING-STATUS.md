# Module Embedding Status Audit

Audit baseline: repository `main` tree and source files inspected on 2026-12-04. This is a source-tree and routing audit, not a production health check.

## What is already in this repository

The module source is not wholly missing. There are already first-party source directories checked into this repository:

| Product directory | Tracked paths in tree | Notable source |
|---|---:|---|
| `products/community/source` | 32 | Express server, browser app, theme, SSO client, tests |
| `products/lms-school/source` | 35 | Express server, portal, API client, SSO, tenant management, exams, migrations and tests |
| `products/code-studio/source` | 113 | React/Vite/Monaco app, runtime worker source, runtime packs, desktop and installer source |
| `products/careers/source` | 13 | Browser app, styles, server and package manifest |

The root app also has shared styling foundations at `src/ui/design-system.css` and `src/ui/accessibility.css`.

## Current blockers to a genuinely self-contained runtime

The checked-in source does not by itself prove that the browser and API use it. The current root `src/platform/module-path-proxy.js` maps these module IDs to configurable upstream URLs:

- Community and Community Hub -> `BARKALMO_MODULE_COMMUNITY_UPSTREAM`
- LMS School -> `BARKALMO_MODULE_LMS_SCHOOL_UPSTREAM`
- Careers -> `BARKALMO_MODULE_CAREERS_UPSTREAM`
- Code Studio browser -> `BARKALMO_MODULE_CODE_STUDIO_WEB_UPSTREAM`
- Code Studio API/WebSocket -> `BARKALMO_MODULE_CODE_STUDIO_API_UPSTREAM`
- Ordering/Rides -> `BARKALMO_MODULE_ORDERING_UPSTREAM`
- Investor Platform/Money Market -> `BARKALMO_MODULE_INVESTOR_PLATFORM_UPSTREAM`

The root `.env.example` currently documents these upstream variables. The root server invokes the module proxy before its static frontend handler. Therefore, for modules mapped in the proxy, a configured upstream can still be required for actual portal functionality even though product source files are present in this repository.

The root Vite build currently includes Code Studio HTML entry points, but the root static alias map inspected on this audit baseline did not include `/digital/code-studio` or `/digital/lms-school`. Community and LMS have source-level SSO/theme files, but their source servers are standalone Express entry points and need safe embedded application factories before they can be mounted in the root API. LMS also has unresolved legacy operational-schema recovery requirements; do not mount it against guessed tables.

Product subdirectories contain their own `render.yaml` files. These are source artifacts only and must not be applied to create module-specific services.

## Next implementation sequence

### 1. Code Studio
- Build the checked-in React/Vite source into the root static output or a deterministic module asset bundle served under `/digital/code-studio/`.
- Ensure every asset, worker, manifest, API request and callback is same-origin and prefix-aware.
- Keep execution requests on the existing Ecosystem API and existing runtime worker; do not add a Code Studio Render service.
- Verify Monaco editor, projects, file operations, data-analysis workbench, runtime selection, execution, uploads/downloads, and desktop install links.
- Remove its external web/API proxy mapping only after route and worker contract tests pass.

### 2. Community Hub
- Embed the checked-in browser build under `/digital/community/`.
- Refactor the existing Express server into a side-effect-free app/router factory; register Socket.IO/WebSocket handlers on the existing API server and define shutdown ownership.
- Route central account SSO, group/chat/file/call signalling and notifications through same-origin Ecosystem routes and the existing community schema.
- Verify existing accounts and memberships before disabling the upstream mapping.

### 3. LMS School
- Recover the exact legacy operational schema and reconcile it with the tenant models before enabling the portal runtime.
- Refactor Express and WebSocket setup into injectable factories with no import-time listener/timer side effects.
- Mount the portal, prefixed APIs, SSO callback, uploads and WebSockets on the existing API server.
- Keep school data tenant-scoped in the existing Ecosystem Supabase project; do not merge or apply the incomplete private-schema migration until schema and compatibility gates pass.

### 4. Careers and remaining products
- Build and mount checked-in source using the shared shell and same-origin routes.
- Move any remaining business logic into existing API adapters/workers, and use existing database schema boundaries.
- Do not treat the presence of source or a product `render.yaml` as evidence of an embedded, working module.

## Non-regression rules

- Do not remove upstream mappings until the equivalent embedded implementation and smoke tests pass.
- Do not change the three existing Render services or create new module services.
- Do not change Supabase production data, schema, secrets or RLS as part of a frontend-only step.
- Keep HR in its separate database.
- Do not claim a module is self-contained or live until it no longer needs a legacy host at runtime and its core workflows pass.

## Code Studio implementation now present on this draft branch

The following first-party integration changes have been committed on this PR branch:
- Added `/digital/code-studio` to the root static alias map, pointing to the root-built `/code-studio/index.html` entry.
- Removed Code Studio from the legacy module proxy map, so its page, assets and WebSocket-like paths no longer fall through to the former Code Studio web/API upstream variables.
- Removed the obsolete Code Studio upstream variables from the root `.env.example`.
- Changed browser cloud execution to call the same-origin `/api/code-studio/runtime/jobs` API rather than an absolute API Render hostname.
- Added a first-party Code Studio route/API contract test and updated the proxy contract test to assert Code Studio is not sent to a legacy upstream.
- Added an Ecosystem navy/teal/aqua theme layer to the Code Studio workspace while preserving its specialist dark IDE surface.
- Updated Code Studio documentation to distinguish the embedded root runtime from the old standalone `server.mjs` and to record the active central-auth project persistence table.

This is source-level integration only. The existing root build/CI must pass, the preview must be deployed from the intended branch, and live browser smoke tests must confirm route assets, sign-in, project CRUD and runtime jobs before Code Studio can be called live. The old standalone `server.mjs` remains in the source tree as legacy code and is not imported by the root API or root Vite entry; remove/retire it only after its remaining features have been mapped to shared Ecosystem adapters and reference checks are complete.

The active browser project store was checked read-only in the existing Ecosystem Supabase project: `public.studio_projects` exists with RLS enabled and an `owner_id -> auth.users.id` foreign key. The `barkalmo_studio` schema also contains older `users`, `projects` and `identity_links` tables. No schema or production data was changed. The current browser client uses the central-auth `public.studio_projects` table; do not switch to the legacy local-user tables without a tested account/data migration.

## Community Hub first-party cleanup now present on this draft branch

The checked-in Community browser source has now been updated to:
- Remove the hard-coded Community Render backend fallback; browser API calls now select the current origin.
- Remove the Google Fonts network dependency and use the local/system font stack plus the shared Ecosystem theme stylesheet.
- Change the Community brand/home links to the Ecosystem root and the Code Studio promo link to `/digital/code-studio/`.
- Point the central account-centre fallback to the first-party `/digital/account.html` route.
- Scope the install manifest and offline service-worker shell to `/digital/community/`.
- Add a contract test that guards against reintroducing the former Community Render host, former Community/Code Studio domains, or Google Fonts.

This is a browser-source cleanup, not yet a completed Community Hub cutover. The root API currently does not mount the Community backend. The Community `server.js` remains a standalone CommonJS Express/Socket.IO application that:
- requires its own `DATABASE_URL` and `JWT_SECRET` at import/start time;
- creates a PostgreSQL pool with `search_path=community,public`;
- creates/updates a local `users` table with password hashes and local roles;
- starts its own HTTP listener and Socket.IO server;
- uses object storage and malware-scanner adapters for uploads.

The existing central SSO bridge in the source still issues a Community-local session token after exchanging the Ecosystem login ticket. Existing local user/profile IDs and memberships must be explicitly mapped to central identity; no email-only auto-linking. A proper embedded factory must inject the existing Ecosystem PostgreSQL pool and central-account resolver, mount the API below `/digital/community/api`, attach Socket.IO to the existing API HTTP server under a dedicated path, and provide explicit lifecycle/shutdown ownership. It must not start a second listener or require a Community-specific Render service.

The current root proxy still handles Community routes before static routing. Do not remove that mapping or claim the portal is usable without its old upstream until the embedded API and Socket.IO handler are implemented and tested. The old Render host has been removed from the Community browser source, but the proxy mapping remains temporarily as a migration bridge. This means this source cleanup alone does not yet guarantee that the existing deployed proxy can continue to reach its upstream; validate the proxy deployment configuration before any cutover.

No database tables, RLS, Supabase settings, Render services or production data were changed in this step.

### Community browser-to-proxy routing correction

The Community browser now uses `/digital/community` as its API base instead of calling root-level `/api/*` endpoints. Its Socket.IO client connects to the Ecosystem origin with the explicit Engine.IO path `/digital/community/socket.io`; the Socket.IO browser script is also rewritten beneath the module prefix by the existing proxy response rewriter. The existing proxy maps these suffixes back to the upstream Community server's `/api/*` and `/socket.io/*` paths, including polling and WebSocket upgrades.

Contract coverage now checks both the browser client paths and the proxy's resolved upstream paths. These are source-level tests only; no successful CI run or deployed smoke test is available yet. Keep the Community upstream configuration in place until the backend is embedded and tested end-to-end.

## Consolidated five-workstream programme

The coordinated scope, shared platform contract, module-specific blockers, implementation tracks and single release acceptance checklist are maintained in [`FIVE-WORKSTREAM-ECOSYSTEM-CONSOLIDATION.md`](./FIVE-WORKSTREAM-ECOSYSTEM-CONSOLIDATION.md). This supersedes the earlier module-by-module sequencing as the programme-level plan; it does not imply any module cutover is complete.


## Careers first-party public vacancy bridge — 2026-12-04

A limited first-party public vacancy bridge has now been added on this draft branch:
- The central gateway exposes unauthenticated GET /api/jobs and GET /api/jobs/:id compatibility routes.
- Both routes read only published, non-expired vacancies from careers_private.vacancies.
- Responses translate central requirements.items and closing_at into the legacy public page's qualifications and deadline fields.
- The copied Careers browser client sends only public vacancy list/detail calls directly to the first-party root gateway; its other legacy endpoints remain on the previous path until individually migrated.
- Contract tests cover list, detail, missing-vacancy behavior and browser routing.

This does not complete candidate auth, application submission, recruiter operations, certificates, inbox, notifications or full browser-to-API integration. Keep the Careers upstream mapping until those workflows pass end-to-end tests. No database migration, data copy, proxy removal, Render change or production deployment was performed.
