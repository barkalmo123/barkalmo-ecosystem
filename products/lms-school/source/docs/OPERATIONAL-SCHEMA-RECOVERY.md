# LMS School operational schema recovery plan

Status: verified source inventory; implementation is intentionally blocked pending recovery of the legacy table contract.

## Why this is required

The LMS server, tenant-management module, and the separately loaded exam module issue Supabase queries against the following relations. The audit includes `server.js`, `tenant-management.cjs`, and `exams.js` (mounted by `server.js`). The original `barkalmo/lms-school` repository contains the four tenant, payment, central-account-link, and preview migrations, but no SQL dump or complete DDL for the legacy operational tables. The existing Ecosystem Supabase project also has no LMS operational tables in `public` or `lms_school_private`.

The private-schema foundation in PR #55 is therefore not, by itself, a deployable LMS database migration. Do not apply it and then point the existing server at that schema until the operational contract below is implemented and verified.

## Runtime relation inventory

| Relation | Runtime responsibility | Migration requirement |
|---|---|---|
| `users` | LMS profile, school role/status, registration and legacy login compatibility | Preserve profile IDs and school-specific attributes; link each eligible profile to `identity_private.accounts(id)`; do not create a second global identity or retain independent password auth after SSO cutover |
| `settings` | LMS configuration and health/readiness lookup | Preserve supported settings keys and values; move to private schema |
| `activity_log` | Security and activity history | Preserve actor, action, timestamp and details; private schema with server-only writes |
| `attendance` | Legacy attendance endpoints | Reconcile with tenant `school_attendance`; one canonical model, no parallel attendance stores |
| `forum_posts` | School discussion/forum features | Preserve school ownership and author references; enforce tenant boundaries |
| `game_permits` | Learning game access/permit flow | Preserve approval state and expiry semantics |
| `homework` | Homework creation and learner submissions workflow | Preserve teacher, class, subject and due-date references |
| `lessons` | Lesson content and learning material | Preserve school, class, subject and author ownership |
| `requirements` | School/learner requirements workflow | Recover exact status and ownership rules from route handlers before DDL |
| `submissions` | Learner work submission | Preserve homework/assessment and learner references; reconcile with assessment results |
| `timetable` | Timetable generation and remedial scheduling; exam scheduling | Preserve class, teacher, subject and schedule constraints |
| `exams` | Exam definitions, publishing and release | Preserve school ownership, schedule, publication and release rules |
| `exam_questions` | Exam question bank and question ordering | Preserve question content, scoring, ordering and exam ownership |
| `exam_attempts` | Learner exam attempts, answers and results | Preserve attempt lifecycle, learner/exam links, timestamps and scoring state |
| `marks` | Legacy markbook and exam result workflow | Reconcile with tenant `school_results`; define one canonical result model |
| `proctor` | Exam proctoring events and violations | Preserve exam-attempt ownership, event type and timestamps |
| `proctor_snips` | Proctoring evidence snapshots | Preserve evidence references and access controls; never expose publicly |
| `schools`, `school_memberships`, `school_* ` | Multi-tenant management | Use the private-schema model from PR #55; verify all route references and tenant RLS/service-role access |
| `barkalmo_account_links` | Central SSO mapping to legacy LMS profile | Retain only as a migration bridge; enforce one central account to one LMS profile and preserve prior school roles |

The list above is the relation inventory referenced through Supabase `.from(...)` calls in `server.js`, `tenant-management.cjs`, and `exams.js` at the time of this audit. It is not a claim that all columns have been recovered. The central billing lookup is handled separately by the correction in PR #58 and must use `billing_private.lms_school_account_subscriptions`, not a duplicate public entitlement mirror.

## Runtime integration findings

The original LMS is not currently mountable as a library:

- The ecosystem API is an ES-module Node HTTP server using a Fetch-standard gateway; the root `package.json` does not directly declare the LMS Express/WebSocket stack.
- The LMS `server.js` is CommonJS, creates its own Express app and Supabase client at module load, starts its own HTTP listener with `app.listen`, and attaches a WebSocket server to that listener. It does not export a side-effect-free app factory.
- The existing module proxy routes `/digital/lms-school/*` to `BARKALMO_MODULE_LMS_SCHOOL_UPSTREAM`; without that environment value, the route intentionally returns 503. No standalone LMS Render service is present or should be added.
- `public/services/lms-school/index.html` is the public marketing/onboarding page, not the authenticated portal. The actual portal HTML, browser API client, SSO callback, and supporting assets live under `products/lms-school/source/public/`.
- The root `src/platform/static-module-paths.js` currently has no `/digital/lms-school` alias. The API checks the module proxy before static routing, so requests currently depend entirely on `BARKALMO_MODULE_LMS_SCHOOL_UPSTREAM`; there is no in-process static fallback for the actual portal. Any embedded cutover must add an explicit LMS entry/assets mapping and route only the LMS API prefix to its own handler, without capturing ecosystem `/api/*` endpoints.
- The browser API client currently calls root-relative `/api/...` endpoints. A same-domain mount therefore needs an explicit collision-safe API prefix/rewrite and a WebSocket upgrade path; otherwise LMS calls would enter the ecosystem API gateway and fail or hit unrelated routes.

A safe single-service integration needs a side-effect-free LMS app factory, an internal-only mount/proxy path, explicit WebSocket upgrade routing, dependency installation in the existing API build, and an authenticated database adapter/schema strategy. None of those may create a fourth Render service or expose LMS tables directly to browser roles.

The source inspection adds these concrete requirements:

- `products/lms-school/source/server.js` currently validates environment variables and creates its Supabase client and Express app at module load, then calls `app.listen(...)` unconditionally. It must be refactored into a side-effect-free runtime factory before it can be imported by the API process; importing it today would attempt a second listener.
- The LMS WebSocket server is attached to that standalone HTTP server at `/ws`. The ecosystem API already handles HTTP upgrades for its module proxy, so an embedded LMS WebSocket handler must be registered on the existing server and accept only the LMS-prefixed upgrade path. It must not start another listener.
- `products/lms-school/source/exams.js` is loaded by the main LMS server and starts a 30-second interval sweeper. Its storage bucket initialization also runs when the exam module is loaded. Both need explicit lifecycle ownership, one-time initialization, cleanup on shutdown, and an injectable clock/timer/storage adapter for tests.
- The LMS frontend's `public/api.js` currently calls root-relative `/api/...`. Its portal API base must become configurable and default to the same-origin `/digital/lms-school/api` prefix when embedded. The SSO callback and static asset URLs must use the same mount base. Rewriting requests must preserve query strings, request bodies, cookies/authorization headers, and upload content types.
- The root package is ESM and currently does not declare the LMS Express, `ws`, `bcryptjs`, `jsonwebtoken`, `cors`, or `nodemailer` dependencies. The LMS package has its own dependency manifest but no shared root lockfile update has been prepared. Dependencies must be pinned and committed to the root lockfile before the API imports the LMS runtime.
- The API must fail closed if the LMS runtime is not configured, while leaving the public marketing page available. No runtime enablement should happen until the legacy schema and central-account compatibility tests are complete.

## Required recovery and cutover sequence

1. Recover every selected column, insert/update payload, filter, ordering, relationship, RPC and uniqueness rule from all LMS route handlers (including `exams.js`), browser API calls, and existing data exports/backups.
2. Create a reviewed field-level mapping from each legacy relation to its canonical private-schema relation. In particular, reconcile legacy `attendance`, `homework`, `lessons`, `submissions` and `timetable` with the newer `school_*` tenant resources instead of creating duplicate stores.
3. Define a profile-to-central-account mapping that preserves LMS profile IDs and school memberships while using `identity_private.accounts` as the central identity source. Do not automatically link by email alone.
4. Add additive migration SQL under `lms_school_private`; do not alter HR schemas, public tables, or unrelated modules.
5. Add contract tests for every relation, required column, tenant ownership predicate, role permission, and SSO transition. Add a migration test against a clean disposable database.
6. Validate a backup/restore and dry-run data migration before any production data movement.
7. Update the LMS server to use the private schema and central identity only after migration and compatibility tests pass.
8. Mount the LMS backend within the existing Ecosystem API deployment. Do not apply the standalone LMS Render blueprint or add another Render service.
9. Smoke-test school owner, admin, teacher, learner and parent workflows, including existing-user linking, preview read-only mode, tenant payments and the shared AI gateway.

## Explicit safety gates

- No production SQL has been applied by this work.
- No live LMS records have been copied, renamed, dropped or rewritten.
- Do not point the current LMS runtime at `lms_school_private` yet: the operational relations are not present.
- Do not merge PR #55 or PR #56 as a substitute for the missing operational schema and backend integration.
- Keep the existing three Render services and the separate HR database unchanged.
- The original LMS repository has no checked-in SQL dump beyond the four migrations already inspected. If a historical database backup exists, use it as a read-only source for DDL and data-shape verification before designing the final migration.
