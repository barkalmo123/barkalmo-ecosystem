# LMS School operational schema recovery plan

Status: verified source inventory; implementation is intentionally blocked pending recovery of the legacy table contract.

## Why this is required

The LMS server and tenant-management module issue Supabase queries against the following relations. The original `barkalmo/lms-school` repository contains the four tenant, payment, central-account-link, and preview migrations, but no SQL dump or complete DDL for the legacy operational tables. The existing Ecosystem Supabase project also has no LMS operational tables in `public` or `lms_school_private`.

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
| `timetable` | Timetable generation and remedial scheduling | Preserve class, teacher, subject and schedule constraints |
| `schools`, `school_memberships`, `school_* ` | Multi-tenant management | Use the private-schema model from PR #55; verify all route references and tenant RLS/service-role access |
| `barkalmo_account_links` | Central SSO mapping to legacy LMS profile | Retain only as a migration bridge; enforce one central account to one LMS profile and preserve prior school roles |

The list above is the exact set of relation names referenced through Supabase `.from(...)` calls in the LMS server and tenant-management source at the time of this audit. It is not a claim that all columns have been recovered.

## Required recovery and cutover sequence

1. Recover every selected column, insert/update payload, filter, ordering, relationship, RPC and uniqueness rule from all LMS route handlers, browser API calls, and existing data exports/backups.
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
