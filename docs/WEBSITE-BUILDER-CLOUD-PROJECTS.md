# Building with Barkalmo — account-owned cloud projects

This increment connects the existing website-builder editor to the Ecosystem API and PostgreSQL project store.

## Customer workflow
- Sign in through the shared Barkalmo account session.
- Create a website project from the selected template and current editor snapshot.
- Save subsequent edits as immutable numbered versions using optimistic concurrency.
- List and reopen projects belonging to the signed-in account.
- Keep a browser-local recovery draft if the user is not signed in or cloud saving is unavailable.

## API
- `GET /api/v1/builder/projects`
- `POST /api/v1/builder/projects`
- `GET /api/v1/builder/projects/:projectId`
- `PUT /api/v1/builder/projects/:projectId`
- `GET /api/v1/builder/projects/:projectId/versions`
- `GET /api/v1/builder/projects/:projectId/versions/:versionNumber`

The central gateway authenticates the session and verifies that the Ecosystem account is active. The project service receives only the verified account subject; it never trusts an owner ID from the browser. All repository reads and writes include owner scope. Saves use an atomic current-version compare-and-swap and write the project snapshot and history row in one transaction.

## Database and security
The Supabase migration creates a backend-only `builder` schema, enables and forces RLS, revokes browser-role access and grants only the trusted `barkalmo_backend` role. Project ownership references the Ecosystem identity account. Do not expose service credentials to the browser.

## Explicit limitations
This increment provides cloud draft persistence and version history only. It does not publish websites, execute customer JavaScript on the control plane, provision Barkalmo subdomains, connect custom domains, enable paid hosting or claim that hosting is live. Those require isolated build workers, object storage, abuse controls, DNS/SSL/domain provider integration, entitlements and production acceptance.
