# Central Ecosystem API Gateway — composition contract

## What this batch connects
The central route registry composes HR employee/payroll workflow, workforce planning, payroll visibility and company-finance route declarations. It validates route IDs and rejects overlapping path-prefix/method combinations so dispatch is deterministic.

The composition factory wraps the existing Fetch-standard gateway security pipeline. It requires injected token verification, authorization, rate limiting, audit and product dispatch functions. Dispatch is selected by a fixed server-side route-ID map; a missing adapter returns 503.

## Product and data boundaries
- HR employee operations, workforce planning and payroll visibility are separate injected HR adapters.
- Company finance is a separate finance adapter and retains its company-versus-merchant ledger boundary.
- No databases or schemas are merged.
- Actor identity comes from the gateway's verified identity object, never request body or caller-selected adapter.
- Domain services remain responsible for department scope, segregation of duties, salary privacy and audit.

## Important limitations
This is a composition factory, not a running server or proof of route mounting. The host application must mount the returned Fetch handler and supply real identity verification, authorization, rate limiting, audit and database-backed domain adapters.

Careers candidate and recruiter APIs now have an explicit bridge and two namespace route groups under /api/careers and /api/admin/careers. The bridge invokes Careers-owned domain services using the verified gateway identity and enforces a 64 KiB request-body limit. Mutations fail closed unless an injected CSRF/origin verifier accepts them. The bridge still requires production service adapters and is not mounted in a live server.

No DB migration was run, no external payment was initiated, and no deployment or billing change was made. Tests are authored but have not been executed here.
