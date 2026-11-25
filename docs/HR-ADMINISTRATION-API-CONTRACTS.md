# Phase 29 — HR administration API contracts

## Delivered
- `src/gateway/hr-administration-routes.js`: protected route declarations for employee directory/create/lifecycle and payroll draft/submit operations.
- `src/hr/employee-administration-http.js`: framework-neutral dispatcher deriving the actor only from the verified gateway identity subject, validating paths, methods, JSON bodies and query allowlists.
- Employee directory now requires a trusted `directoryScopeResolver`. It returns either `{ allDepartments: true }` or a non-empty `{ allDepartments: false, departmentIds: [...] }`; requested department filters outside that scope are rejected. The repository receives the effective department predicate and must apply it before pagination.
- `previews/hr-administration-api-preview.html`: endpoint and security-flow preview.

## Endpoints
| Method | Path | Capability |
|---|---|---|
| GET | `/v1/hr/employees` | `hr:employees:read` |
| POST | `/v1/hr/employees` | `hr:employees:manage` |
| PATCH | `/v1/hr/employees/{id}/lifecycle` | `hr:employees:manage` |
| POST | `/v1/hr/payroll/drafts` | `hr:payroll:draft:create` |
| POST | `/v1/hr/payroll/{id}/submit` | `hr:payroll:submit-for-approval` |

## Important boundaries
- This is an API contract/dispatch adapter, not a mounted HTTP server.
- No concrete database adapter is implemented. The connected GitHub account currently exposes only `barkalmo123/barkalmo-ecosystem`; the separate database project is not available for inspection. No database engine or schema is assumed.
- The trusted capability/role resolver, department scope resolver, durable audit repository and HR repositories must be composed on the server. Never accept roles or department IDs as proof of authority from a browser.
- Repositories must enforce department filters inside the database query before pagination and use atomic expected-version compare-and-swap for lifecycle changes.
- Employee creation and lifecycle changes are audited by the domain service. Audit failure must fail closed in production.
- Payroll routes prepare and submit drafts only. Payment transfer is not performed. Provider payment evidence is not exposed through this HTTP adapter because a browser-supplied provider reference is not proof of payment; a verified provider webhook/reconciliation flow is required.
- Termination does not yet revoke central identity sessions or other product access. That requires the separate identity service integration and an explicit, tested revocation contract.
- Careers vacancy automation remains behind its own adapter and is not triggered by this milestone.

## Verification status
Source and test files were committed through GitHub and read back. Tests were authored but not executed in this environment. No build, migration, live database, gateway mount or deployment was run.
