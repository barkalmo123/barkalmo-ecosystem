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

## Current limitations

This is an early front-end prototype, not the hosted website-builder service. Drafts remain in the current browser and are not synced to an account or server. HTML export is a local file and is not an online publish action.

Not implemented yet:
- Account authentication and cloud project storage.
- Multi-page visual canvas, drag-and-drop sections and asset library.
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
