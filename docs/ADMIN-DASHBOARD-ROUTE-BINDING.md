# Administrator dashboard — route and permission binding

## Navigation source of truth

`src/admin/navigation.js` now builds its module catalogue from the central `ecosystemRoutes` registry. A navigation entry is retained only when every declared route ID exists and at least one route is authenticated. Each entry carries its actual page URL, API base path and route IDs for traceability.

Current page/API mappings:
- Overview → `/admin-dashboard.html` → `/v1/admin/dashboard`
- Employee administration → `/admin-employees.html` → `/v1/hr/employees`
- Department management → `/admin-hr-departments.html` → `/v1/hr/departments`
- Workforce planning → `/admin-workforce.html` → `/v1/hr/workforce`
- Payroll payment status → `/hr-workspace.html` → `/v1/hr/payroll/payment-status`
- Restricted compensation → `/hr-workspace.html` → `/v1/hr/payroll/compensation`
- Company finance → `/finance-dashboard.html` → `/v1/finance/dashboard`
- Roles and permissions → `/admin-permissions.html` → `/v1/admin/access`
- Audit and security → `/admin-audit.html` → the registered audit/security endpoints.

## Authorization model

The browser requests `GET /v1/admin/workspace/bootstrap`. The gateway authenticates the session and checks `admin:dashboard:read`; the workspace service derives the account ID from the verified gateway identity and loads capabilities through the injected trusted `resolveAccess` adapter. No role or capability query parameters are accepted. The browser does not submit a role name to choose its workspace.

The resulting navigation is a usability projection, not an authorization boundary. Every API call must independently pass gateway capability checks and product-domain authorization. Department-scoped services must still enforce the caller's trusted department scope.

Compensation navigation requires the exact `hr:payroll:amounts:read` grant. Ordinary employee/team views use the distinct payment-status capability and must not receive salary amounts.

Role presets in `dashboard-model.js` remain illustrative examples only; production grants must come from the trusted access store. The route registry contains APIs, not proof that each page has a complete operational UI or that all product adapters are mounted.

## Verification and remaining work

Tests now cover route-backed navigation, role-specific visibility and compensation separation. They are authored but have not been executed here. The central gateway is still a composition factory; production authentication, access resolver, API adapters, database persistence, page-to-API integration and deployment must be supplied by the host application.
