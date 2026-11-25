# Phase 24 — Employee Dashboard and HR Administration

## Scope
Adds a permission-checked service boundary for employee self-service and HR operations, plus an interactive HTML preview.

### Employee self-service
- Resolve the employee record from the verified account session; do not accept a client-selected employee ID for personal records.
- View safe profile details, onboarding checklist and own leave requests.
- Submit leave requests with validated date ranges.
- Read own attendance history and own payslips only.
- Keep payslip access private and separate from the general employee directory.

### HR administration
- Review pending leave requests with an audit reason and optimistic version input.
- Produce date-scoped attendance reports under a dedicated permission.
- Update onboarding checklist items with an audit reason.
- Keep HR permissions separate from compensation/payroll permissions.

## New implementation
- `src/hr/employee-self-service.js`: injected repository and authorization boundary.
- `test/employee-self-service.test.js`: conformance-oriented tests authored.
- `previews/employee-dashboard-hr-preview.html`: responsive interactive preview with illustrative data.

## Required permissions
- `hr:self-service:use`
- `hr:leave:review`
- `hr:attendance:read`
- `hr:onboarding:manage`
- `hr:payslips:read`

The existing Phase 23 payroll rights remain separate. A generic employee or HR directory permission does not grant access to salary or bank information.

## Not connected / not verified
No employee database adapter, leave/attendance/payslip storage, time-clock integration, route mounting, account-to-employee provisioning, manager team-scope policy, leave balance engine, payroll engine or production UI integration is included. Tests are authored but have not been run. The preview uses sample data only and cannot submit real leave requests or expose real documents.

## Production acceptance gates
1. Resolve employee identity only from a verified session and enforce tenant/company scope.
2. Enforce row-level authorization in each repository/API; never rely on hidden UI tabs.
3. Define leave types, calendars, balances, public holidays and approval delegation with company policy.
4. Connect attendance source and correction workflow with immutable audit.
5. Generate and store payslips only after reconciled payroll; deliver privately.
6. Add manager team-scope rules and retention/privacy controls.
7. Run automated unit, integration, authorization-matrix and accessibility tests.
