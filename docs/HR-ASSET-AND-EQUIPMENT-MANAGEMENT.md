# Phase 42 — Company asset register and equipment custody

## Scope
Introduces an asset register, department-scoped inventory, employee assignment and return, damage/loss/maintenance reporting, employee self-service custody view and exit-clearance check.

## Asset lifecycle
Available → assigned → available, maintenance, damaged or lost. Retired/disposed states are supported by the schema for later authorized disposal workflow. Asset tags are unique identifiers at the persistence layer; asset registration does not buy equipment or make payments.

## Access
- Employees see their own assignment/custody records only.
- Department managers see assets and assignments within trusted department scope.
- Asset administrators manage inventory and assignments.
- Purchase cost, supplier and book value fields require the separate assets:financials:read capability.
- All operations require verified actors and append-only audit.

## Exit clearance
The service can mark company_assets/equipment clearance complete only after no active assignments remain. A lost asset remains an incident and must be formally resolved/waived through a separate authorized process; this implementation intentionally does not treat a lost asset as returned.

## Adapter and transaction requirements
Adapters must enforce unique asset tags, tenant/department predicates before pagination, atomic expectedVersion updates, and safe idempotent assignment reservation. Assignment creation and asset status update currently span repositories; production must use one database transaction or a durable outbox/saga with reconciliation. Never enable this service against non-transactional adapters without that guarantee.

## Limitations
This phase adds service, schema, route declarations, tests, docs and preview only. No persistent database, route mounting, procurement, depreciation engine, insurance claim, disposal approval or live employee equipment view is connected. Tests are authored but not executed.
