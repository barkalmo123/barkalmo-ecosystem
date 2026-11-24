# Building with Barkalmo — Project Storage

## Goal

Move website drafts from browser-only local storage to account-owned cloud projects, while keeping the website builder separate from the ecosystem control plane and other Barkalmo products.

## Service contract

`src/builder/project-service.js` is a dependency-injected service layer. It provides:
- Create project and initial version.
- List projects belonging to the verified account.
- Read a project only when the owner matches.
- Save a new version using optimistic concurrency (`expectedVersion`).
- Read/list version history only for the owner.

The service requires a server-verified identity envelope with `authenticated: true` and a stable `subject`. Never construct this identity from request body fields or unverified browser metadata. The API server must validate the access token (issuer, audience, signature, expiry and session status) before invoking this service.

## Persistence adapter contract

A production store must implement:
- `createProjectWithVersion({ project, version })` — one database transaction.
- `getProjectById(projectId)`.
- `listProjectsByOwner(ownerAccountId, { limit, cursor })`.
- `appendVersionIfCurrent({ projectId, ownerAccountId, expectedVersion, projectPatch, version })` — one transaction with an atomic compare-and-swap update.
- `getVersionByNumber({ projectId, ownerAccountId, versionNumber })`.
- `listVersions({ projectId, ownerAccountId, limit })`.

The owner predicate must be part of every SQL statement, not merely a prior application-level check. The compare-and-swap must update only where both `project_id`, `owner_account_id` and `current_version = expectedVersion` match, and append the version in the same transaction. A stale write returns a conflict; it must never overwrite a newer save.

## Database schema proposal

`database/migrations/001_builder_project_storage.sql` defines a private `builder` schema with projects and immutable version snapshots. It enables RLS and deliberately grants access only to the server-side `service_role`. The schema must not be exposed to the Data API. The service role bypasses RLS, so it must remain server-side and must never be sent to the browser.

**The SQL file is a proposal only. It has not been applied to the connected Supabase project.** Before applying it, review the migration against the live project, confirm the backend's database connection method, configure backups and run migration verification.

## Limits and validation

The service validates project name, editor mode, content-field shape and source-size limits before persistence. Enforce the same limits at the API boundary and database/storage layer. Add rate limits, per-account project quotas, version retention and storage usage accounting before launch.

## Security and operations

- Do not execute customer JavaScript on the control-plane server.
- Store uploads in private object storage with tenant-scoped paths and short-lived signed URLs.
- Scan uploaded assets and enforce file type/size limits.
- Run publish builds in disposable isolated workers with no access to platform secrets or other tenants.
- Keep audit events for project creation, edits, publish, domain changes and deletion.
- Support export and account-requested deletion, subject to retention obligations.
- Use idempotency keys for create/publish/domain operations.

## Current limitations

There is no production API route, persistent storage adapter, database migration deployment, object storage, account login flow, build worker or hosting provider connected yet. The browser builder remains local-only until these components are deployed and tested end to end.
