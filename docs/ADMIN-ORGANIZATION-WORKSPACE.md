# Organization & Department Administration Workspace

## Phase 55 scope
A central organization workspace to govern departments, subdepartments, leadership ownership, reporting structure, employee assignments, workforce positions, Careers requisitions and department finance visibility.

## Reuse and boundaries
- Workforce planning already accepts an injected `departmentRepository` and validates active departments for position and budget operations. This phase does not create a competing department persistence service.
- Employee assignment/transfer remains owned by the HR lifecycle workflow. The organization workspace must call its approved service rather than directly editing employee records.
- Careers owns vacancy and candidate workflows. A position/requisition can be linked to a department, but vacancy publication still requires authorized approval.
- Finance owns budgets and compensation records. Department reporting is scope-filtered; payroll salary amounts remain separately permissioned.
- Product databases remain separate; no cross-product shared-table shortcut.

## Model and preview
- `src/admin/organization-model.js` builds and validates a department hierarchy, detects missing parents/cycles, calculates directory summary counts, checks department scope and validates a versioned department-change proposal.
- `admin-organization.html` is a lightweight workspace entry page.
- `previews/organization-admin-preview.html` is a standalone illustrative interface with hierarchy, governance and linked-workflow concepts.
- All preview counts, departments and leadership labels are illustrative, not live company records.

## Required production controls
1. Trusted identity and server-side `org:read`, `org:manage`, restructure approval, department scope, succession and budget permissions.
2. Repository transactions and optimistic version checks for hierarchy and leadership changes.
3. Approval and append-only audit for department creation, archive, reparenting, head assignment, transfers and restructuring.
4. Effective-dated employee transfers, reporting-line validation, no orphaned active employees, and HR lifecycle/outbox integration.
5. Workforce position and budget linkage with finance ownership and least-privilege compensation visibility.
6. Careers requisition mapping with admin approval before vacancy publication.
7. Succession plan privacy and access controls.
8. Migration review, route mounting, integration tests, concurrency tests, backups and production acceptance.

## Current limitations
No live department repository or authenticated organization API was confirmed in this phase. The existing HR department and employee-transfer foundations must be located and contract-checked before mounting this workspace. This phase adds a UI entry point and pure model helpers only. Tests are authored but not run. No DB migration, production organization change, employee transfer, budget update or vacancy publication occurred.
