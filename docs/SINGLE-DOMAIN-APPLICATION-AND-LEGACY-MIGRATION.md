# Single-domain application and legacy project migration contract

## Product requirement

Barkalmo Ecosystem is one application on one public origin:

- Example canonical origin: `https://ecosystem.barkalmo.co.ke` (the final hostname is to be confirmed before DNS cutover)
- Public product routes use paths on that origin, for example:
  - `/e-commerce`
  - `/careers`
  - `/code-studio`
  - `/community`
  - `/academy`
  - `/lms-school`
  - `/website-builder`
  - `/portfolio-builder`
  - `/cyber-services`
- Authentication is shared. After sign-in, the server-authorized account roles and capabilities determine which workspaces and actions are available.
- Product navigation must not send a user to a legacy Pory page, another Render hostname, or an external product deployment. External providers may be used as APIs behind the application, but the browser-facing experience remains on the ecosystem origin.
- A route may show an integrated module, a clear migration state, or an access-denied state. It must never masquerade as a completed integration.

## Application architecture

1. One public application shell owns the header, navigation, account controls, route handling, responsive layout, and shared error/loading states.
2. The route registry maps stable paths to module identifiers and page components. Module links use internal paths only.
3. One authenticated workspace shell loads the caller's workspace catalogue from the trusted API. The browser must not infer roles from user-editable metadata, query parameters, or local storage.
4. Product modules mount within the shell using their own API adapters and data contracts. Product databases remain independently owned; the central identity database stores identities, grants, invitations, and audit/access metadata only.
5. A product can be imported as native components/pages or integrated behind a same-origin reverse-proxy/API boundary. A link to a legacy UI is not an acceptable final integration.
6. Where a legacy product has its own frontend, its UI, routes, assets, and workflows must be migrated or rebuilt inside the shared shell. Its old database must not be silently merged into the identity database.
7. API calls may use internal server-side service connections. Browser requests should use same-origin paths such as `/v1/...`; credentials and database URLs must never be exposed to the browser.
8. All routes must support direct navigation, refresh, browser back/forward, and authenticated deep links without leaving the canonical origin.

## Legacy source migration

Each source project is imported in a controlled sequence:

1. Inventory its repository, branch, build system, environment variables (names only), routes, UI, API endpoints, database schema, authentication, storage, payment flows, scheduled jobs, and external dependencies.
2. Record source commit and a file-level migration manifest. Preserve licensing, authorship, and history where practical.
3. Map its authentication to the shared identity session while preserving product-specific authorization and database ownership.
4. Port UI and assets into the shared application. Replace cross-domain navigation with internal routes and same-origin API calls.
5. Port server-side workflows into approved product adapters. Do not copy production secrets, credentials, or personal data into source control.
6. Migrate product data only through explicit, tested, reversible migrations. Do not drop or retire the source database during import.
7. Add unit, integration, authorization, accessibility, and end-to-end tests for each module.
8. Deploy to Preview, validate the full user journey, then promote to the canonical domain.
9. Keep legacy deployments available for rollback until data parity, redirects, account continuity, and acceptance checks pass.

## Current source-access facts

At the time this contract was added, the connected GitHub account exposed only `barkalmo123/barkalmo-ecosystem`. Repository search for Barkalmo also returned only that repository. The older GitHub account's repositories are therefore not currently available to this integration and cannot yet be cloned or inspected.

The existing Pory platform and its Airtable-backed course data are known migration sources, but no Pory/Airtable source export or connected source access is currently available in this repository session. No claim is made that those projects or data have already been imported.

## Release gates

- Every public product path remains on the one confirmed ecosystem hostname.
- No product card points to a legacy hostname or standalone page as its final destination.
- Shared sign-in and role/capability enforcement are tested for customer, business-client, employee, merchant, candidate, and administrator journeys.
- Product APIs and data stores are verified independently.
- No production data or secrets are lost or copied into Git.
- Direct route loads, refresh, browser history, 404 handling, and mobile navigation are tested.
- DNS, old Pory pages, and old Render services are not retired until the above checks and rollback procedures are complete.

## Domain cutover

The current Preview and API Render services are staging infrastructure. The canonical custom domain must be attached to the production frontend only after the integrated shell and routes are validated. DNS cutover, Pory retirement, and deletion of old deployments are separate, explicitly reviewed release actions; they are not implied by a code merge.
