# Workforce planning API and Careers handoff

## Gateway endpoints
- `GET /v1/hr/workforce/positions`
- `POST /v1/hr/workforce/positions`
- `PATCH /v1/hr/workforce/positions/:positionId`
- `GET /v1/hr/workforce/analysis`
- `GET /v1/hr/workforce/budgets`
- `POST /v1/hr/workforce/budgets`
- `POST /v1/hr/workforce/positions/:positionId/requisition-suggestion`
- `POST /v1/hr/workforce/positions/:positionId/requisition-approval`

All requests require a verified identity subject from the shared gateway. The dispatch layer passes only that actor identity to Workforce Planning. Department scope, permissions and compensation budget visibility are enforced by the domain service using trusted resolvers. Request bodies are allowlisted and query parameters are strict.

## Vacancy lifecycle
1. Approved position establishment defines department, title, employment type and headcount.
2. Workforce analysis compares approved headcount, occupied positions and existing requisitions.
3. A manager may request a vacancy draft only where an uncovered approved gap exists.
4. The draft is created in Careers and linked idempotently to the position.
5. HR approval is a separate action; Careers publication remains governed by Careers vacancy approval and its human review process.
6. A published vacancy is not a hire. A successful candidate still requires accepted offer and explicit HR onboarding handoff.

## Outstanding production dependencies
This is a gateway dispatch module; the central gateway route registry must register each route ID and mount the dispatch. Persistent workforce repositories, transaction guarantees, Careers adapter credentials, database migrations and production tests remain to be integrated after the full database transfer. Tests are authored, not executed. No payroll or payment transfer is initiated by these endpoints.
