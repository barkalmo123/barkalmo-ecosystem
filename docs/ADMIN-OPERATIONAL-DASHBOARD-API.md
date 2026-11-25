# Admin operational dashboard API

## Endpoint
`GET /v1/admin/dashboard/snapshot` requires a verified identity and `admin:dashboard:read`. An optional single `section` query parameter selects one of: `ecosystem`, `people`, `careers`, `finance`, `operations`.

## Data contract
The service is read-only and aggregates injected product adapters. Each section reports `healthy`, `degraded` or `unavailable`, a source update timestamp and an allowlisted set of non-financial operational counts. Missing adapters are explicitly unavailable; failed sources are degraded and do not prevent other sections from loading.

People source reads receive department IDs from a trusted scope resolver. The dashboard never accepts department scope or actor identity from the query/body. Salary amounts, compensation totals, bank details, merchant balances and personal candidate data are not part of the dashboard projection. Payroll paid/unpaid headcounts may be included, but not salary amounts.

## Product boundaries
Each source is independently injected and remains backed by its own product database/service. The aggregator does not query cross-product tables or merge databases.

## Production requirements
Connect trusted identity/capability authorization, department scope resolution, read-only source adapters, monitoring, cache policy and server mounting. Department and finance services must enforce their own permissions again. The endpoint and service contract are committed; no live adapters are configured and tests have not been executed.

## Browser host authentication contract
The dashboard client expects the host application to provide `window.barkalmoAuth.getAccessToken()` and return a short-lived access token from its approved secure identity flow. The client sends that token as a Bearer credential and does not persist it in local storage or session storage. This provider is an integration contract only; no implementation or live identity session is included in this repository batch. Without it, the dashboard explicitly reports that secure authentication is not connected.
