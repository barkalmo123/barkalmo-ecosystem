# Department customer service payments

## Behaviour
- Only a trusted payment-provider verification path may call `recordConfirmed`; browser-submitted payment claims are not accepted.
- Confirmed payments are attributed to the service-owning department and, when known, the assigned employee.
- Employees see only their own assigned customer-service receipts in Daily Payments.
- Heads of Department and other authorized department leads see receipts for their trusted department scope and currency-separated totals.
- Finance/global readers may see all departments only when their trusted scope resolver grants it.
- No 8 a.m.–7 p.m. or other time-of-day visibility cutoff is applied. Historical rows remain queryable under the same role scope.
- Amounts are stored in minor currency units; the UI/API can format them for display.

## Integration requirements before production
The migration must be applied to the dedicated HR database. Each provider callback/verification adapter must call the service only after cryptographic/provider verification and exact amount/reference matching. The provider adapter must supply department and employee attribution from trusted service assignment records, never from customer request fields. The read repository and employee/department scope resolvers must be wired into the HR API before the feature is exposed in the employee or HOD dashboard.

## HR API paths added
- `GET /v1/hr/domain/self/daily-payments` — the signed-in employee's own assigned service-payment history.
- `GET /v1/hr/domain/department/daily-payments` — the caller's trusted department scope, with optional `departmentId`, `from`, `to`, and bounded `limit` filters.
- Both endpoints fail closed with `503 DEPARTMENT_PAYMENTS_UNAVAILABLE` until the service is injected into the HR API composition. Query parameters cannot supply employee identity or expand trusted department scope.
- The service/provider attribution configuration can be completed later in the Super Admin Dashboard. These endpoints do not allow client-side payment creation or configuration.

- `GET /v1/hr/manager/daily-payments` — department-manager/HOD view; registered in the unified gateway with the dedicated `hr:service-payments:department:read` capability. The payment service still enforces trusted department scope.
- The employee workspace now has a Daily Payments panel that displays verified attributed receipts and reports when attribution configuration is not yet enabled.
