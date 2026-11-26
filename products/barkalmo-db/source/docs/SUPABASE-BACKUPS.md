# Barkalmo DB — Supabase Storage backups

Barkalmo DB can store verified snapshot archives in a **private Supabase Storage bucket**. This is an off-site backup layer, not a replacement for the engine's local WAL/index filesystem.

## Supabase project

Use the existing free Supabase project **barkalmo's Project**. The bucket is:

- ID/name: `barkalmo-db-backups`
- Visibility: private
- Maximum object size: 50 MiB
- Accepted types: `application/octet-stream`, `application/json`

The bucket was created without adding a public read policy. The server uses a service-role credential, which must remain in Render and must never be exposed to browsers or committed to Git.

## Render environment variables

Add these to the existing `barkalmo-db-v1-staging-aand` service:

| Variable | Value |
|---|---|
| `SUPABASE_URL` | `https://qgwwnsofmdzrufhcgcpx.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | The project's service-role/secret key, entered privately in Render |
| `SUPABASE_BACKUP_BUCKET` | `barkalmo-db-backups` |
| `SUPABASE_BACKUP_INTERVAL_MINUTES` | `5` |

Do not put the service-role key in GitHub, a browser app, or a public environment variable. Keep the existing Render variables; merge these settings rather than replacing the environment.

## How it works

- Every five minutes while the service is awake, Barkalmo creates a checksummed engine snapshot and uploads its TAR archive in 8 MiB parts.
- Each part is SHA-256 checked. The manifest and `latest.json` pointer are uploaded only after all parts succeed.
- The bucket is private. The admin-only endpoints are `GET /admin/backups/status` and `POST /admin/backups/run`.
- On startup, if `DATA_DIR` is missing or empty, the service downloads the latest backup, verifies each part, and runs the existing restore verifier before opening the engine.
- Startup restore never overwrites a non-empty local data directory.

## Limits and operational warning

Supabase Free storage is quota-limited and the free upload-size cap is 50 MiB per object; this implementation keeps each object below that cap. Monitor the project's Storage usage. The current release does not yet automatically prune historical backup folders, so do not enable this on a busy production database without a retention/cleanup policy.

Render Free uses an ephemeral filesystem and can spin down. A five-minute schedule reduces the normal backup interval while the instance is awake, and shutdown attempts a final backup, but this is **not zero-data-loss durability**. A crash, network outage, quota exhaustion, or sudden termination can lose writes made since the last successful cloud backup. Keep this release experimental until restore drills and production security/load tests pass.
