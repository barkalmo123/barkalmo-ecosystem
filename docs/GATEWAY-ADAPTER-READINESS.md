# Central gateway adapter readiness

## Why this exists
A successful Render build and a running Node process do not prove that every registered API route has a product adapter. The gateway previously returned a runtime 503 only when an unconfigured route was called. This could make an incomplete API appear ready.

## Coverage model
- Every route in `ecosystemRoutes` must have one fixed server-side dispatcher key.
- `getEcosystemDispatcherCoverage(dispatchers)` checks that each route maps to a function and that the mapping contains no stale route IDs.
- Missing product adapters remain explicit; no route is silently redirected to a different product database or stubbed as success.
- `/health/live` continues to report whether the process is running.
- `/health/ready` now requires both a successful central database readiness check and complete dispatcher coverage. It returns HTTP 503 with a non-sensitive count summary while either check is incomplete.
- Detailed missing route IDs are written to server logs, not returned by the public readiness endpoint.

## Product/database isolation
The central platform database remains responsible for identity/access control and audit. HR, Careers, company finance and other products must connect through their own approved adapter/repository boundaries. This check verifies adapter presence only; it does not prove database connectivity, authorization correctness, schema compatibility, or end-to-end product behavior.

## Acceptance
- Route registry validation passes.
- Every route has exactly one dispatcher mapping.
- Missing adapters produce an incomplete coverage report.
- Complete adapter functions produce a complete report.
- Readiness remains false when database or gateway coverage is unavailable.

Tests are authored in `test/ecosystem-gateway.test.js` and `test/platform-readiness.test.js`; they have not yet been executed in this environment.
