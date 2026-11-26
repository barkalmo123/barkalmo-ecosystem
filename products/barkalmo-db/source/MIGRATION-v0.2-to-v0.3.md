# Migrating v0.2 → v0.3

The migration **copies** v0.2 data into a **new** v0.3 data directory. The v0.2 files are only read; the tool records their
SHA-256 before and after and fails if they changed. The destination is never overwritten. **Nothing here has been run against your real data or on Render** — rehearse first.

## What is migrated
* Every document and index definition (replayed from `engine.wal`, v0.1 and v0.2 record formats, exactly as v0.2 replays it).
* `control-plane.json`: projects, and API keys (**same keys keep working**; hashes are copied; revoked stay revoked). They are placed in an organization called *Legacy (migrated from v0.2)* so they appear in the admin dashboard.

## What changes for clients
See *Behavior changes vs v0.2* in the README. In short: specific HTTP status codes instead of 400 for everything, same-type range comparisons, unknown operators → 400, reserved names (`collections`, `transactions`, `query`), admins must sign in again, `/health` reports `"engine":"BDB-0.3"`.
The data API (`/v1/...`) request/response shapes are unchanged.

## 1. Rehearse locally (recommended)
Copy the v0.2 `DATA_DIR` (`engine.wal`, `control-plane.json`) to your machine, then:
```bash
node scripts/migrate-v0.2-to-v0.3.js --from ./copy-of-v02-data --to ./v03-data --dry-run   # reports counts, writes nothing
node scripts/migrate-v0.2-to-v0.3.js --from ./copy-of-v02-data --to ./v03-data             # real run + verification
```
The run succeeds only if every document, index definition and key re-read from the new directory equals what the v0.2 WAL replays to
(digest compared), the engine integrity check passes, and the v0.2 files are byte-identical. It writes `MIGRATION-REPORT.json` into the new directory.
Options: `--skip-invalid` (migrate despite WAL lines that v0.2 itself ignores, or skip an index that cannot be recreated — it is reported), `--force-live` (only if you are certain v0.2 is idle).
If a run fails, the partial output is renamed to `<to>.failed-<timestamp>` (never deleted).

## 2. Production on Render (manual steps — I did not and will not do these for you)
The v0.2 service has its disk mounted at `/var/data` with `engine.wal` there. v0.3 uses a **sub-directory** `/var/data/v0.3`, so v0.2's files stay untouched.
1. Take a disk snapshot/backup in Render (check availability on your plan) and download a copy of `/var/data/engine.wal` and `control-plane.json`.
2. Note the current v0.2 commit/image so you can redeploy it (rollback).
3. **Stop writes to v0.2** (suspend the service, or put it in maintenance). The tool refuses if `engine.wal` changed in the last 5 seconds.
4. Deploy v0.3 to the same service **with `DATA_DIR=/var/data/v0.3-bootstrap`** (a throw-away empty directory; this avoids the app creating `/var/data/v0.3` before migration).
5. Open a Render Shell on the v0.3 service and run:
   ```bash
   node scripts/migrate-v0.2-to-v0.3.js --from /var/data --to /var/data/v0.3 --dry-run
   node scripts/migrate-v0.2-to-v0.3.js --from /var/data --to /var/data/v0.3
   ```
   (Stop the bootstrap app first if Render's shell is attached to a running container that holds the disk — the disk is a single-instance mount.)
6. Set `DATA_DIR=/var/data/v0.3` (the blueprint already does) plus the new variables (`TRUST_PROXY_HOPS=1`, `REGISTRATION_MODE=approval`, …) and let the service restart.
7. Smoke test: `/health`, sign in at `/`, check *Overview* counts against `MIGRATION-REPORT.json`, call the API with an existing key.
8. Only after a sustained period of success consider removing `/var/data/v0.3-bootstrap`. **Keep `engine.wal` and `control-plane.json` until you are fully confident** — they are your rollback baseline.

## 3. Rollback
* v0.3 refuses to open a directory containing `engine.wal` (it tells you to migrate) and never modifies it, so v0.2 data is intact.
* To roll back: redeploy the v0.2 image with `DATA_DIR=/var/data`. v0.2 will read exactly the data it had before.
* **Writes made on v0.3 after cutover are not carried back** (there is no downgrade tool). Decide a cutover/rollback window accordingly.
* `rollback/v0.2/` in this project is the untouched v0.2 source with `MANIFEST.sha256` (verify with `cd rollback/v0.2 && sha256sum -c ../MANIFEST.sha256`).
  The original upload `barkalmo-db-v0_2.zip` had SHA-256 `3dcc21da7e5bd9fe854d395868c9f3969e55c41b8000f64fc589196f12226930`.

## 4. DNS / domain (`db.barkalmo.co.ke`)
Not changed by this project. When ready: add the custom domain in Render, create the CNAME it shows at your DNS provider, wait for the certificate, then verify `https://db.barkalmo.co.ke/health`. Keep `CORS_ORIGINS` aligned with the domains your browser apps use.
