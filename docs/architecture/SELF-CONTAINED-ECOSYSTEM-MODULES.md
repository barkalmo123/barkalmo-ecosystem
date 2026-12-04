# Self-contained Ecosystem Modules

## Decision

The canonical runtime and source of every Barkalmo product module is this repository: `barkalmo123/barkalmo-ecosystem`.

A module must not require the former `barkalmo` GitHub account, a repository in that account, a GitHub Pages/raw-content URL, a second module website, or a separately deployed module backend in order to render, sign in, navigate, or perform its core work. GitHub is source control, not a production content server.

All module source, compiled browser assets, styles, route definitions, server handlers, migrations, tests, and runtime adapters are checked into this repository. Production browser pages load from the Ecosystem origin under first-party routes (normally `/digital/<module-id>/`). Assets and module API calls must resolve beneath that route or to documented same-origin Ecosystem endpoints.

Legitimate provider integrations (payment processors, email delivery, AI providers, object storage) may remain where a feature requires them. They must be called server-side through an Ecosystem-owned adapter, with secrets only in existing service environment configuration. The browser must never expose provider secrets, load its UI from a provider, or depend on the old GitHub account. Provider outages must show a recoverable error state, not a blank module.

## Shared Ecosystem design system

Every module adopts the Ecosystem shell and design tokens. Specialist workspaces (IDE, school MIS, community feed, storefront, creative canvas) may retain their functional layouts, but must look and behave like one product family.

Brand tokens:
- Deep navy: `#12345B`
- Teal: `#087F9A`
- Aqua: `#13A7AA`
- White: `#FFFFFF`
- Soft-blue surfaces and accessible neutral text/border tokens.

Use semantic CSS variables such as `--bk-brand-navy`, `--bk-brand-teal`, `--bk-brand-aqua`, `--bk-surface`, `--bk-text`, `--bk-border`, and `--bk-focus-ring`; avoid module-specific hard-coded palettes.

Experience contract:
1. Shared Ecosystem navigation, module switcher, account menu, help entry point, breadcrumbs, and return-to-Ecosystem destination.
2. Consistent page widths, spacing, card radius, elevation, typography hierarchy, controls, and loading/empty/error states.
3. Mobile-first responsive layouts for Android and desktop, without ordinary-page horizontal overflow.
4. Keyboard-operable controls, visible focus, semantic landmarks/headings/labels, sufficient contrast, descriptive accessible names, reduced-motion support, and touch-friendly targets.
5. No duplicate sign-in, registration, password reset, or role management. Use central Ecosystem identity and module-scoped authorization.
6. Specialist layouts may be denser where justified, but must use the shared tokens, controls, shell and accessibility contract.
7. “Home” always returns to the Ecosystem root, never a legacy site.

## Canonical source ownership

All required module files are committed in this repository. Follow existing module conventions and avoid unnecessary file moves. A typical module package may use:

```text
products/<module-id>/
  source/
    client/       # browser application source
    server/       # server handlers and adapters
    public/       # module-owned static assets
    migrations/   # additive schema-scoped migrations
    tests/        # contract and functional tests
  README.md       # build, route, env, data ownership, operations
```

A module may keep its current source layout where migration risk is lower. The acceptance requirement is first-party source ownership and a reproducible root build, not a cosmetic directory rename.

## Runtime and hosting boundaries

- Preserve the existing three Render services: Ecosystem API, existing runtime worker, and Ecosystem static preview. Do not create one Render service per module.
- Browser routes, API routes, auth callbacks and WebSockets use first-party same-origin paths.
- Namespace module APIs (for example `/digital/<module-id>/api/*`) so they cannot capture unrelated Ecosystem `/api/*` endpoints.
- Embedded backends export side-effect-free application factories/handlers. Importing a module must not start another HTTP listener or unmanaged timers.
- Register WebSockets on the existing API HTTP server with module-specific paths and explicit lifecycle cleanup.
- Static assets are built into the Ecosystem static output and served by the existing preview service.
- The existing runtime worker remains the shared isolated execution service for workloads that require it (such as Code Studio); it is not a separate module host.
- No remote iframe or reverse-proxy dependency on a former module deployment is acceptable as the final production architecture. Do not silently redirect users to old module domains during migration.

## Data, identity and security

- Use the existing Ecosystem Supabase project and each module's assigned private schema/data boundary. Do not create a second Supabase project for a module.
- Central identity is authoritative. Preserve module profile IDs, memberships, tenant boundaries and user-owned records through explicit mapping; never auto-link by email alone.
- Apply tenant-aware authorization and RLS. Shared hosting does not mean unrestricted shared data.
- Keep HR in its separate database. Do not fold the family heritage system or excluded Barkalmo database products into this Ecosystem.
- Do not apply migrations or change production data until schema recovery, backup/restore, RLS, compatibility and rollback tests pass.
- Keep service-role credentials, payment credentials and provider tokens server-side. Never commit secrets or expose them in browser bundles.

## Module acceptance gates

A module is complete only when:
1. Full source and assets are present here; its build does not fetch code from the former GitHub account.
2. Normal routes and deep links load on the Ecosystem origin without a legacy module host.
3. Styles use shared design tokens and the shell/navigation match the Ecosystem.
4. Central sign-in, existing-account linking, role authorization, logout and session expiry work without a second module account system.
5. Core workflows, data access, uploads/downloads, payments where applicable, background work and WebSockets work through existing Ecosystem services.
6. Schema ownership, RLS, tenant isolation and migration/rollback tests pass.
7. Mobile, keyboard, screen-reader semantics, contrast, focus and loading/empty/error states are tested.
8. Root build and CI can build/test the module reproducibly.
9. No runtime request to a legacy GitHub repository, legacy module domain, or module-specific Render/Supabase deployment is required.
10. Existing three Render service definitions and the separate HR database remain intact.

## Migration order and safeguards

Prioritize known usability blockers: Community Hub central sign-in; LMS School route and existing-school account continuity; then Code Studio blank-screen/runtime integration. Continue with Careers and the remaining modules. Preserve source product capabilities and specialist workflows while replacing their shell, identity and deployment boundaries.

Before removing a legacy proxy or service dependency, prove the embedded implementation serves the required pages, APIs, uploads and WebSocket events. Keep cutovers reversible until production smoke tests pass. A marketing page rendering does not make a module live.

This document defines the target architecture; it does not claim that all modules have already been copied, embedded, tested, or switched.
