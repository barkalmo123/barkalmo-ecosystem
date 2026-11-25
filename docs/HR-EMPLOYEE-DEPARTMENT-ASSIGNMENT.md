# Phase 31 — Employee department assignment and transfer

## Delivered
- Employee creation resolves `departmentId` against the injected department repository and rejects missing or archived departments.
- Department transfers require the dedicated `hr:employees:department:transfer` capability, a non-empty reason and positive expected version.
- Transfer targets must exist and be active; transferring to the current department is rejected.
- Employee repository transfer is an atomic compare-and-swap contract. The repository must persist the new department, transfer metadata and incremented version together.
- Successful transfers append an audit event. A failed audit append fails the request rather than silently accepting an unaudited transfer.
- Added a protected `POST /v1/hr/employees/{employeeId}/department-transfer` route declaration and HTTP dispatch contract.
- Added authored tests for missing/archived departments and authorized transfer behavior.

## Persistence and security requirements
The employee repository must implement `transferDepartment({employeeId, departmentId, expectedVersion, reason, updatedAt, updatedBy})` atomically and return null for stale versions. The department repository must resolve a department by ID from the approved HR data boundary. Authorization must derive the dedicated transfer capability from trusted server-side policy; request body fields never grant permission.

## Not yet production-connected
No concrete HR or department database adapter, database migration, route mounting, trusted capability resolver, production audit adapter or staging environment is connected. Tests are authored but have not been executed. This phase does not claim live employee records or live department transfers. The separate database project is still not available through the connected GitHub installation.
