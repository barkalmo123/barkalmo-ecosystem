# HR Workspace — Phase 27

## What was added
- `hr-workspace.html`: dedicated responsive HR workspace page.
- `previews/hr-workspace-preview.html`: matching HTML preview artifact.
- `src/admin/navigation.js`: Employees & HR and Payroll navigation entries now point to the workspace.
- `vite.config.js`: includes the workspace as a multi-page build input.

## Workspace areas
1. Overview and payroll completion summary.
2. Employee directory with local-only add-employee demonstration.
3. Team payment-status list with no compensation fields.
4. Compensation view controlled by a demonstration role selector.
5. Payroll gross/deductions/net calculator for draft illustration only.
6. Compensation audit history, role-scoped in the demonstration.

## Important preview limitations
All employee, payroll and audit rows are fictional sample data in the browser. The role selector is only a visual demonstration and is not an authorization mechanism. Local preview additions disappear on refresh. No records are persisted, no payslips are issued, no statutory deductions are calculated, no payroll is submitted or approved, and no payment is initiated.

## Production connection still required
- Mount the Phase 26 payroll gateway routes and dispatch adapter in the deployed gateway.
- Connect durable employee, payment-status, payroll and append-only audit repositories.
- Connect a trusted server-side identity/role/department resolver and enforce department scope inside repository queries.
- Replace sample UI data with authenticated API requests and enforce permissions server-side for every endpoint.
- Implement employee onboarding, employment lifecycle, leave, attendance, payslip and payroll preparation workflows with durable storage.
- Validate Kenyan statutory payroll calculations against current requirements before operational use.
- Add audit history pagination, export policy, retention and monitoring.

## Build and tests
This commit updates the Vite multi-page input, but a build and automated test suite have not been executed in this environment. Production readiness is not claimed.
