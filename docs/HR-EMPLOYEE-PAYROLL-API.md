# HR employee, payroll and collaboration API

## Employee operations
- `GET /v1/hr/employees?departmentId=&limit=` — scoped directory; personal identifiers and compensation are excluded from ordinary directory projections.
- `POST /v1/hr/employees` — create an onboarding employee record with audit reason.
- `PATCH /v1/hr/employees/:employeeId/department` — department transfer with expected version and reason.
- `PATCH /v1/hr/employees/:employeeId/employment-status` — controlled lifecycle transition with effective date, expected version and reason.

## Payroll workflow
- `POST /v1/hr/payroll/drafts` — prepare a draft from employee IDs and approved pay-period inputs through the active Super Admin-approved company payroll ruleset for the pay period and currency.
- `POST /v1/hr/payroll/drafts/:payrollId/review` — approve or return a versioned draft.
- `POST /v1/hr/payroll/drafts/:payrollId/submit` — submit the approved draft for finance approval.

The gateway uses one payroll workflow route and delegates fine-grained prepare/review/submit authorization to the payroll domain service. The employee-operations payroll methods that accept arbitrary gross/deduction amounts are not exposed by this API. No transfer is initiated; provider-confirmed payment evidence is recorded through the separately authorized payment-evidence workflow.

## Careers and collaboration
- `POST /v1/hr/careers/vacancies/sync` — synchronize an approved requisition through the injected Careers adapter.
- `POST /v1/hr/team/work-items` — create a collaboration work item through the collaboration adapter.

## Security and data rules
The central gateway must authenticate and authorize each declared route. Domain services independently enforce actor permissions, department scopes, employee lifecycle transitions, payroll approvals and audit. Employee directory projections must not expose national identifiers, bank accounts, tax PINs, personal email or salary amounts. Team-wide payment status is provided by the separate payroll visibility service; compensation amounts remain a separate restricted endpoint.

## Integration dependencies
Register `employeeOperationsRoutes` in the central gateway route bundle and compose `createEmployeeOperationsDispatch` with employee and payroll services. Configure durable HR repositories, Super Admin company payroll rules and capability grants, trusted scope resolver, audit sink, Careers adapter, collaboration adapter, CSRF policy, rate limiting and monitoring. No government payroll integration or statutory rate source is assumed. Tests are authored but not executed. No live payroll payment is performed.

## Company payroll policy administration

- `GET /v1/hr/domain/payroll/rulesets?status=active|draft|returned|all`
- `POST /v1/hr/domain/payroll/rulesets`
- `POST /v1/hr/domain/payroll/rulesets/:rulesetId/review`
- `GET /v1/hr/domain/payroll/rulesets/effective?period=YYYY-MM&currency=KES`

The company defines all earnings, allowances, deductions, tax rules, employer costs, currency and effective dates. Rule drafts require a separate reviewer. The calculation engine has no built-in Kenya Government/KRA/NSSF/SHA or other jurisdiction-specific payroll rates. Ruleset management requires `hr:payroll:rules:manage`; approval requires `hr:payroll:rules:approve`.

