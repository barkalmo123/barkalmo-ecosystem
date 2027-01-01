# Code Studio database and service cutover

**Status:** Blocked operational runbook. No database or Render configuration has been changed by this document.

## Verified observations (2027-01-01)

- Render API service: `barkalmo-code-studio-api-7s3t` (`srv-dc1c4k7f3r2c73c9srm0`).
- Its repository is `barkalmo/barkalmo-code-studio`; Render tracks `feature/cloud-foundation`.
- Its configured environment contains a `DATABASE_URL` key. The value is not reproduced here.
- Startup logs repeatedly report that the configured Postgres tenant/user cannot be found.
- The database hostname identifier in the connection configuration maps to the Supabase project named **money market**, whose current status is **INACTIVE**.
- Do not restore, migrate into, or reuse that project for Code Studio without an explicit data-owner decision. It is a separate named product/data boundary.
- The active Barkalmo ecosystem Supabase project already has the `barkalmo_studio` schema with `users`, `projects`, and `identity_links`. RLS is enabled on all three. The observed row counts were zero at audit time.
- The API service is a separate repository/service from the ecosystem API. The main ecosystem database having the required schema does not automatically make the standalone service use it.

## Safe remediation sequence

1. **Confirm the authoritative data source.** Use the active ecosystem project only if Code Studio ownership is confirmed. Before changing the service, inspect any recoverable data in the old database through an authorized backup/recovery process. Never infer that an inactive database is disposable.
2. **Back up first.** Take a recoverable snapshot/export of the selected source and record timestamp, project ID, migration version and restore test. Do not export password hashes or user data into Git.
3. **Validate schema compatibility.** Compare the standalone API queries with the active `barkalmo_studio` schema and migration history. Confirm uniqueness, foreign keys, RLS, service-role access, identity-link behavior and project ownership isolation.
4. **Prepare a secure connection change.** An authorized operator must set the Code Studio API's `DATABASE_URL` in Render from the Supabase dashboard's connection details. Do not put the URI, password, service-role key or JWT secret in a PR, issue, log or chat. Do not use the inactive money-market project's credentials.
5. **Align source and deploy branch.** Rebase the standalone Code Studio repository's intended production branch against its reviewed release commit. Do not switch Render to `main` or merge the stale feature branch until CI and the migration comparison pass.
6. **Deploy to staging first.** Confirm `/health` reports database connected; verify central SSO login and account linking; create, update, list and delete a disposable test project; confirm one queued execution completes in the isolated worker and logs contain no source or secret material.
7. **Verify authorization.** Test that one account cannot read or modify another account's projects, linked accounts cannot fall back to local-password authentication, and expired/revoked central sessions are rejected.
8. **Cut over with rollback.** Record old and new Render deploy IDs and a rollback plan. Keep the old database unchanged until the new service passes acceptance and the data owner approves retirement.
9. **Production acceptance.** Require successful health, SSO, project CRUD, runtime execution, artifact download, quotas, rate limits, monitoring and a tested restore before marking Code Studio verified.

## Required acceptance evidence

- [ ] Data owner confirms authoritative database and backup/restore point.
- [ ] Database schema and migrations match the API source revision.
- [ ] Render connection updated without exposing secrets.
- [ ] Render branch points to reviewed release source.
- [ ] Health endpoint returns database connected.
- [ ] Central SSO, account linking, revocation and tenant isolation pass.
- [ ] Project CRUD persists in the authoritative database.
- [ ] Runtime queue/worker executes a real supported-language job in isolation.
- [ ] Secure artifact download and retention behavior pass.
- [ ] Monitoring and rollback are documented and exercised.

**No database restore, secret update, migration, branch switch, deployment or deletion is authorized by this runbook.**
