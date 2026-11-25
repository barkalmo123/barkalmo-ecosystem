# Role and permission management

## Administrator workspace
The browser page is `/admin-permissions.html`. It obtains a short-lived bearer token through the host contract `window.barkalmoAuth.getAccessToken()`; it does not persist tokens. Without the host identity bridge it fails closed.

## API contract
All routes are registered under `admin-role-permissions`, product `admin`, and require verified authentication plus `admin:permissions:manage`.

- `GET /v1/admin/access/roles` — list global roles and department roles within the actor's assigned department scope.
- `POST /v1/admin/access/roles` — create a role. Body: `{ role, reason }`.
- `PATCH /v1/admin/access/roles/:roleId` — update a custom role. Body: `{ changes, expectedVersion, reason }`. Optimistic version checks prevent silent overwrites.
- `GET /v1/admin/access/assignments?accountId=&departmentId=` — list assignments subject to department scope.
- `POST /v1/admin/access/assignments` — assign a role. Body: `{ targetAccountId, roleId, departmentId, reason }`.
- `DELETE /v1/admin/access/assignments/:assignmentId` — revoke an assignment. Body: `{ reason }`; revocation is a soft state transition, not deletion.

## Permission model
- The assignable capability catalogue is derived from the administrator module capability catalogue; unknown capabilities are rejected.
- Roles are either global or department-scoped. Department roles require a department ID; global roles cannot carry a department ID.
- Department managers can manage only roles and assignments within their resolved department scope. They cannot create global roles.
- The trusted `canGrantCapabilities` repository policy must check every requested capability against the actor's own delegable authority and the relevant department scope. Having permission to manage role records alone does not imply authority to grant every permission.
- Self-assignment is blocked. System roles are immutable. Role changes require a current version and reason.
- Every create, update, assignment and revocation writes an audit event inside the same transaction.
- Protected-access policy hooks must prevent removal/downgrade of the last effective access administrator and other configured protected principals.

## Required transactional repository adapter
The service requires `repository.transaction(fn)` to provide serializable transactions or equivalent row locks. The transaction object must implement:
`listRoles`, `findRoleByKey`, `insertRole`, `getRole`, `updateRole`, `canGrantCapabilities`, `assertRoleChangeAllowed`, `accountExists`, `insertAssignment`, `getAssignment`, `assertAssignmentRevocationAllowed`, `revokeAssignment`, `listAssignments`, and `appendAudit`.

The adapter must enforce unique role keys, assignment constraints, department-scoped reads, active-assignment uniqueness, audit durability and lockout protection. Access/identity records remain in the authoritative identity store; this module stores only role definitions, scoped assignments and audit references. It does not merge product databases.

## Deployment and verification
The route is registered in the central gateway and mapped to dispatcher key `adminRolePermissions`. The host must compose `createRolePermissionDispatch({service})` into the gateway dispatcher map and mount the gateway. The production identity resolver, department resolver, transactional repository, audit storage and token provider are not configured in this commit. Tests are authored but have not been executed; no database migration has been applied.
