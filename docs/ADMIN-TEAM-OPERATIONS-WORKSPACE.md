# Phase 59 — Team operations and collaboration workspace

## Existing boundaries
- HR owns employee identity, status and department assignment. Use employee IDs and trusted department scopes; never copy compensation, bank/tax identifiers, credentials or private HR notes into team work.
- `src/hr/employee-lifecycle-relay.js` already declares a collaboration consumer. Its adapter is the integration seam for joiner, transfer and leaver membership events.
- Community Hub remains a separate product for chat, groups, calls and community content. This workspace is for internal work management, not a replacement messaging platform.
- Notifications remain a separate provider-backed service. Task, due-date and approval alerts require an explicit notification adapter and delivery receipts.

## Added
- `src/admin/team-operations-model.js`: privacy-safe work-item projection, filtering, aggregate work summaries and assignment validation.
- `admin-team-operations.html`: responsive team work queue and department coordination overview using synthetic sample tasks.
- `previews/team-operations-preview.html`: standalone design preview.
- `test/team-operations-model.test.js`: sanitization, filtering, work summary, assignment policy and readiness tests.
- Central administrator quick-access link and master scope register update.

## Target functional scope
Projects and department workspaces, project membership, goals and milestones, tasks/subtasks, assignees and contributors, due dates, dependencies, blockers, evidence, completion review, shared calendars, requests and approvals, time/work reporting, manager dashboards, audit and notification receipts.

## Governance
- Assignment requires a trusted permission, active employee, matching department scope, reason and expected record version.
- Cross-department assignments require explicit project membership and a separately authorized scope grant; a client-side filter is not authorization.
- Requesters cannot approve their own requests. Delegations are scoped, time-limited and audited.
- Work reports capture task progress and outcomes only; sensitive HR and payroll data is excluded.
- Employee lifecycle events update collaboration membership idempotently through the existing relay; no new employee identity store is created.

## Production gates
No persistent task/project schema, authenticated API, approval queue, calendar service, notification delivery, live HR connector, Community Hub connector or collaboration consumer implementation was added. The HTML page uses synthetic sample records only. Tests are authored but not executed. No build, migration, deployment or real employee assignment occurred.
