# Phase 60 — Employee Self-Service Portal

## Reuse-first integration
- Existing `src/hr/employee-self-service.js` is the authoritative employee self-service service.
- Its `dashboard`, `requestLeave`, `myAttendance` and `myPayslips` operations resolve the employee by verified account ID; the browser must never submit an arbitrary employee ID for personal records.
- Leave review and onboarding checklist management remain privileged HR operations.
- Team tasks are sourced from Team Operations through a scoped adapter. The portal must not copy payroll or private HR records into the collaboration store.

## Added
- `src/hr/employee-portal-model.js`: safe employee view projection, leave input validation and summary helpers.
- `employee-dashboard.html`: responsive employee portal prototype.
- `previews/employee-self-service-preview.html`: standalone concept preview.
- `test/employee-portal-model.test.js`: privacy, leave validation and summary tests.
- Central administrator quick-access and master scope register updates.

## Employee portal scope
Personal employment summary; assigned work; leave requests and status; attendance; own payslips; onboarding checklist; requests for equipment, expenses, profile changes and workplace support; policies, announcements, training and development.

## Explicit gaps
The current portal HTML is a prototype with synthetic data. It is not wired to identity, HR, payroll, attendance, team operations or notifications. Existing HR self-service has no general employee profile mutation, expense claim, equipment request or unified request-centre endpoint. Those capabilities must be implemented in their owning HR/finance/asset services with approval and audit before they are enabled. Own payslips are private to the verified employee. Salary values must never leak into team task or employee-directory views.

## Production gates
No API routes, DB schema, authenticated session integration, profile mutation, expense/equipment workflow, live leave submission, payslip download, calendar or notifications were added. Tests are authored but not executed. No build, migration, deployment or live employee data was changed.
