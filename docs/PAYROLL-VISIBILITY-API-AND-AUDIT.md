# Payroll Visibility API and Compensation Audit — Phase 26

## Scope
Adds two protected, read-only API route declarations and a gateway dispatch adapter. It does not connect a live HR database or mount a deployed HTTP server.

## Routes
- `GET /v1/hr/payroll/payment-status?payPeriod=YYYY-MM&limit=100` requires `hr:payroll:payment-status:read`.
- `GET /v1/hr/payroll/compensation?payPeriod=YYYY-MM&departmentId=...&limit=100` requires `hr:payroll:amounts:read`.

Only `payPeriod`, `departmentId`, and `limit` query parameters are accepted. Limits are 1–500. The verified gateway `identity.subject` is the only actor identifier passed to the service; no account, role or department fields are accepted from the browser.

## Authorization and data minimization
The service resolves roles, permissions and department IDs using its trusted server-side `accessResolver`. Department manager employee rows are defensively filtered against those trusted department IDs after repository retrieval. The employee repository must ALSO enforce the departmentIds filter in its database query; response filtering is not a substitute for query-level tenant/department isolation.

The team status projection never includes compensation fields. Amount access remains separate from payroll preparation, approval and payment execution.

## Compensation read audit
The service requires `auditRepository.append(event)`. Every successful compensation read appends `payroll.compensation.read` with actor account ID, pay period, department scope, record count and timestamp. Salary amounts are excluded. Audit failure rejects the amount request (fail closed). The audit adapter must be durable, append-only and monitored; the production implementation should add request/correlation ID and retention policy.

## Repository adapters still required
- Employee repository: `list({limit, departmentId, departmentIds})`, with department scope enforced in the database query.
- Payment status repository: `listForEmployees({employeeIds, payPeriod})`.
- Payroll amount repository: `listForPeriod({payPeriod, departmentId, departmentIds, limit})`, with scope enforced in its query.
- Trusted access resolver: resolve account roles, permissions and department assignments from authoritative records.
- Audit repository: durable append-only `append(event)`.

## Not yet implemented
No HR database adapter, schema migration, production access resolver, durable audit adapter, actual HTTP server mount, employee UI integration, export/pagination workflow, payroll transfer or payment provider is connected. Existing tests are authored but have not been executed in this environment. Do not treat this as production payroll access.

## Preview
See `previews/payroll-api-audit-preview.html`.
