# Offline Company System — product boundary and integration plan

## Product boundary

The Offline Company System is a separate Barkalmo product. It is not the Barkalmo Ecosystem admin dashboard, the Community Hub, the Barkalmo Family System, or Barkalmo Database. It must have its own application lifecycle, access policy, deployment configuration and product-owned data model.

## Intended capabilities

- Employee directory and role-scoped staff workspace.
- Departments, reporting lines, leave and attendance workflows.
- Work plans, tasks, approvals and internal notices.
- Payroll records and payslip access, with statutory calculations enabled only after a current Kenya ruleset is reviewed and tested.
- Finance and procurement workflows only through approved company-finance controls; no direct bank transfer or merchant-fund custody.
- Offline availability for explicitly approved read-only workspaces and previously synchronized non-sensitive reference material.
- A clear online/offline indicator and last-successful-sync timestamp.

## Offline safety rules

1. Do not cache authentication tokens, passwords, payroll amounts, bank details, identity documents, private HR attachments or other sensitive records in the service worker cache.
2. Do not create a browser-side shadow database for authoritative employee, finance or payroll records.
3. Until a separately reviewed encrypted local-storage and conflict-resolution design is approved, offline mode is read-only and limited to non-sensitive reference content.
4. All writes require an online session and must be re-authorized by the product API.
5. A stale offline view must be labelled with its last synchronization time; it must never appear as current data.

## Barkalmo Database integration boundary

Barkalmo DB v0.3 remains a separate, experimental product. Its repository documentation states that it has not been deployed, load-tested or independently security-audited, and that its Barkalmo SSO client has only been tested against a mock. Therefore this product must not connect to it or store company records there yet.

When the database is approved for integration, use its documented HTTPS API and a dedicated least-privilege service identity. Do not share service-role credentials with browser code. Do not point the Offline Company System at Barkalmo DB's internal data directory or embed its engine in this product.

### Required approval gates before enabling the connector

- A real Barkalmo DB deployment with a verified HTTPS health endpoint.
- Green DB unit, recovery, backup/restore and security checks on the deployed release.
- A documented tenant and project ownership mapping for the company.
- A dedicated API key restricted to the minimum required project and scopes.
- Confirmed TLS, request limits, backup/restore ownership and incident response.
- A verified identity contract (OIDC or an explicitly approved service-to-service token flow).
- A data-processing and retention decision for employee and financial records.
- End-to-end tests proving tenant isolation, authorization, audit history and revocation.

Until every gate is met, the DB connector remains disabled. The product must continue to use its own approved storage adapter; no fallback may silently write to a different database.

## Current status

This is an architecture and security boundary, not a deployed offline application. No user data is stored or synchronized by this document. Implementation can proceed in isolated product-owned components, but production activation and Barkalmo DB connectivity remain blocked pending the gates above.
