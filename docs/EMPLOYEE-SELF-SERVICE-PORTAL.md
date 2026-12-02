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

## Current integration
The authenticated employee portal UI now calls the HR domain API for `/v1/hr/domain/self`, own attendance, own payslips, assigned assets, leave balances, leave requests and attendance clock-in/clock-out. `src/hr/hr-domain-http.js` dispatches these routes to the HR self-service, attendance and asset services. Personal records are resolved from the verified account identity; the browser does not supply an employee ID. Team Operations is a separate scoped service and must be joined through an employee-owned assignment adapter rather than copying employee or payroll records into the collaboration database.

## Remaining gaps
General employee profile mutation, expense claim submission, equipment request submission, a unified request centre, notifications, calendar integration and a complete assigned-work feed are not yet implemented as employee-facing production workflows. The portal must not advertise these as active until the owning service, authorization, persistence and audit are in place. Own payslips remain private to the verified employee. Salary values must never leak into team task or employee-directory views.

## Production gates
The source contains authenticated session integration and HR API dispatch for the current self-service scope, but this does not establish that every route is configured and accepted against the live HR database. Run the HR migration/readiness checks and authenticated end-to-end acceptance for self profile, leave request, attendance, assets and payslips before declaring the portal live. Tests must pass in CI; no synthetic data should be shown as authoritative.


## Input and concurrency hardening
The self-service domain now validates that attendance queries contain a valid ordered date range no longer than 366 days. Leave review requires a positive expected version so concurrent HR reviewers cannot silently overwrite a newer decision. Regression tests cover invalid ranges and missing versions.
