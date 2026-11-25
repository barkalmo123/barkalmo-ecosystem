# Phase 30 — HR department management foundation

## Delivered
- `src/hr/department-operations.js`: permission-checked department list/create/update/archive domain service.
- `src/hr/department-administration-http.js`: framework-neutral HTTP dispatch.
- `src/gateway/hr-department-routes.js`: protected route declarations.
- `contracts/hr/department.schema.json`: department record contract.
- `previews/hr-department-management-preview.html`: illustrative department management preview.

## API
- `GET /v1/hr/departments` — `hr:departments:read`; optional `includeArchived=true|false`.
- `POST /v1/hr/departments` — `hr:departments:manage`; create with reason.
- `PATCH /v1/hr/departments/{departmentId}` — `hr:departments:manage`; edit name/description with expectedVersion and reason.
- `POST /v1/hr/departments/{departmentId}/archive` — `hr:departments:manage`; archive with expectedVersion and reason.
- No hard-delete endpoint.

## Persistence contract
The injected repository must implement `create`, `get`, `list`, `update`, and `archive`. Enforce unique normalized department codes at the storage boundary. Updates must use atomic expectedVersion compare-and-swap. Archive must atomically refuse while active employees, open requisitions, or other live dependencies still reference the department; return null for stale versions and a typed conflict for active dependencies. Do not implement archive as a read-then-write race.

## Security and limitations
- Actor comes from verified gateway identity; permissions are resolved by an injected trusted authorization adapter.
- Audit writes are awaited; production audit adapter must be durable and append-only and fail closed.
- This service does not yet enforce department existence when creating/updating employee records; that must be added alongside the concrete HR repository integration.
- The connected GitHub account exposes only `barkalmo123/barkalmo-ecosystem`; the separate database project is not visible. No DB engine, schema migration or production adapter is assumed.
- Route declarations are not mounted into `src/gateway/handler.js`.
- Tests are authored but not executed; no build or deployment was run.
