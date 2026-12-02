# Team Operations persistence and activation

Team Operations is served by the dedicated HR product and database. It is not stored in the central ecosystem database and it does not use Community Hub as its task database.

## Database prerequisite

Apply `database/migrations/030_hr_domain_records.sql` to the dedicated Barkalmo HR PostgreSQL database after the existing HR migrations (009–014). The migration creates the generic typed-record table used by HR workforce, attendance, leave, asset, performance and team-work repositories. It enables row-level security and grants the private HR application role only the table operations needed by the HR service.

The HR product startup readiness probe checks that `hr_private.domain_records` exists, RLS is enabled, and the `barkalmo_hr_app` role has the required privileges. If those checks fail, the HR product dispatcher remains unavailable rather than falling back to synthetic records.

## API

- `GET /v1/hr/team/work-items?limit=200` — list only work items inside the caller's trusted department scope.
- `POST /v1/hr/team/work-items` — create a task with title, team, project and department; optional assignee must be an active employee in that department.
- `PATCH /v1/hr/team/work-items/:id` — update status and/or assignee with an expected version and an audit reason.

All endpoints require the `team:collaboration:use` capability. The service independently checks identity, department scope and assignee eligibility. Status updates use optimistic version checks. Salary, bank, identity and private HR fields are removed from task responses.

## Operational acceptance

After the migration is applied, verify the HR service readiness probe, then sign in as a permitted manager and create, list, update, refresh and re-open a work item. Confirm that another department cannot read it, an inactive/out-of-department employee cannot be assigned, stale versions return a conflict, and the HR audit log records each mutation.

GitHub Actions covers the domain and HTTP contracts; those tests do not substitute for the database migration or a live Render/HR-service check.


## Read-boundary hardening

The Team Operations service now applies its own department and status filter after the repository query as a second boundary, and returns only an explicit task-field allowlist (`id`, title/description, team/project/department/assignee identifiers, due date, priority, status, audit timestamps/actors and version). Unknown fields and employee/payroll/private HR attributes are omitted by default. The regression suite covers a deliberately over-broad repository response and injected sensitive fields.
