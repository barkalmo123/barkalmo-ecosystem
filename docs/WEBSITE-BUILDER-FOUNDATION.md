# Building with Barkalmo — Website Builder Foundation

## Included in this repository

- A separate Vite page at `/builder.html`.
- Three starter templates: Studio Business, Personal Portfolio and Product Launch.
- Visual content fields for page heading, introduction and call-to-action text.
- Custom-code editor areas for HTML, CSS and JavaScript.
- Sandboxed iframe preview with a restrictive Content Security Policy that blocks network connections from previewed code.
- Desktop and mobile preview widths.
- Browser-local draft saving and standalone HTML export.
- Main ecosystem portal navigation to the builder preview.

## Project storage foundation

- `src/builder/project-service.js` defines account-owned project operations and immutable version-history semantics through an injected persistence adapter.
- `src/builder/postgres-project-store.js` implements a PostgreSQL pool adapter with owner-scoped queries and transactional version writes.
- `src/builder/project-handlers.js` defines authenticated Fetch API handlers for create/list/read/save/version-history operations. It requires a server-side access-token verifier and never trusts an owner ID from the request body.
- `database/migrations/001_builder_project_storage.sql` proposes a private backend-only schema with RLS enabled and direct browser grants revoked.
- `test/website-project-service.test.js` and `test/website-project-handlers.test.js` cover ownership boundaries and optimistic concurrency.

The account-owned project service, PostgreSQL adapter and gateway API are now mounted. The cloud-project migration has been applied and its forced-RLS policies verified. The editor can create, list, reopen and version-save cloud drafts for a signed-in account.

## Current limitations

This is an early front-end prototype, not the hosted website-builder service. Browser-local recovery drafts remain available, and account cloud projects now sync through the authenticated API. HTML export is still a local file and is not an online publish action.

Not implemented yet:
- [x] Account authentication and cloud project storage.
- Multi-page visual canvas, drag-and-drop sections and cloud-backed asset library.
- Server-side build pipeline, isolated build workers and production hosting.
- Free Barkalmo subdomain allocation and custom-domain purchase/connection.
- DNS, SSL, registrar/reseller integration, renewals and domain dashboard.
- Server-side usage quotas, subscription billing and payment integration.
- Automated browser, accessibility, security and build verification.

## Security boundary

The preview iframe uses a sandbox without same-origin privileges and a restrictive CSP. This reduces preview capabilities but does not replace a production custom-code execution architecture. Never execute customer code in the ecosystem control plane. Production builds must run in disposable, resource-limited workers with no access to platform secrets, internal services or other tenants.

## Next implementation sequence

1. Add authenticated project APIs and tenant-owned project storage.
2. Add a proper page/section model and visual canvas controls.
3. Add asset management and safe upload processing.
4. Build isolated build/publish workers, preview URLs and rollback.
5. Implement the Barkalmo subdomain allocator and domain provider adapter.
6. Add registrar/reseller integration after provider and commercial approval.
7. Enforce plan entitlements and usage metering server-side.
