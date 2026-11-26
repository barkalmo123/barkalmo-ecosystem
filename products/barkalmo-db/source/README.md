# Barkalmo DB v0.3

An experimental, single-node document database engine with a hosted multi-tenant API (DBaaS), built for Barkalmo
products. Target deployment: **Render** with a persistent disk, domain `db.barkalmo.co.ke`.

> **Status: experimental.** v0.3 has been tested locally (see *Verification*), **not deployed anywhere, not load-tested
> and not independently security-audited.** Read *Known limitations* and `docs/DEPLOY-RENDER.md` before putting customer data in it.
> v0.2 is preserved unmodified in `rollback/v0.2/` as the rollback baseline.

**Zero npm dependencies.** v0.3 runs on Node ≥ 20 using only built-in modules (`node:http`, `node:crypto`, …). That removes
install/supply-chain steps but means the HTTP router, JWT (HS256) and password hashing (scrypt) are implemented here on top
of Node's crypto primitives instead of `express`/`jsonwebtoken`/`bcryptjs`.

## What v0.3 adds (status of every agreed item)

| Area | Status | Notes |
|---|---|---|
| Persistent disk-backed B-tree indexing | ✅ Implemented | Copy-on-write B+tree per index, CRC-checked, dual headers; used by `find`, unique constraints and SQL. Auto-compacts. |
| WAL rotation | ✅ Implemented | Size-based segments (`WAL_SEGMENT_BYTES`), checksummed records with LSN + timestamp, gap/corruption detection. |
| Database compaction | ✅ Implemented | Snapshot + index rewrite + optional pruning of unneeded WAL/snapshots. **Dry-run by default; deleting needs `prune:true`.** |
| Snapshots | ✅ Implemented | gzip, SHA-256-checked, atomic; used to speed recovery; manual + optional scheduled. |
| Point-in-time recovery | ✅ Implemented (build-and-switch) | Builds a **new, verified** data directory at an LSN/timestamp. Never touches the live DB; switching is a manual step. |
| Customer registration & organization accounts | ✅ Implemented | Register → **confirm email** → (admin approval by default) → projects, members with roles (owner/admin/developer/viewer). |
| Sign-in with Google / GitHub / email + password, **email confirmation before first sign-in**, forgot/reset password | ✅ Implemented; tested against local mocks only | See `docs/AUTH.md`. **Not yet run against real Google, GitHub or a real mail provider.** SMTP, Resend and console mail transports. |
| API-key management & revocation | ✅ Implemented | Create (scopes, expiry), list, revoke (now or after a grace period), rotate; hashes only stored; audit-logged. |
| Usage limits & monitoring | ✅ Implemented | Per-org/project limits (docs, storage, keys, projects, req/min, req/day), usage metering, `/metrics` (Prometheus), disk guard. |
| JavaScript SDK | ✅ Implemented & tested | `sdk/javascript` against a live server. |
| Python SDK | ✅ Implemented & tested | `sdk/python`, stdlib only, tested against a live server. |
| PHP SDK | ⚠️ Written, **never executed** | No PHP runtime was available when building. Run `php -l` and your own smoke test first. |
| **AI assistant in the SQL console** (debug SQL, diagnose the whole project, act only with your permission, personalized) | ✅ Implemented; tested against a local mock of the Anthropic API only | `docs/AI.md`. Off until `ANTHROPIC_API_KEY` is set. Three permission modes, per-action approval cards, consent, masking, quotas |
| **SQL console: run all your SQL** (scripts, history, saved queries) | ✅ Implemented | multi-statement scripts, run-selection, history, saved queries, "ask the AI to fix this" |
| **Project health & integration report** | ✅ Implemented | limits, keys, which SDK calls, grouped API errors, missing indexes; also feeds the assistant |
| **Sign in / sign up with Barkalmo Digital Platform** + **member perk (free storage)** | ✅ Implemented as a standard OIDC client; **never run against the real barkalmo.co.ke** | `docs/BARKALMO-SSO.md` lists what the platform must expose. Members get 500 MB / 250k docs (+50 MB per course) |
| Improved admin dashboard | ✅ Implemented & browser-tested | `/` — overview, orgs, projects/keys, storage & recovery, console, audit. |
| Customer developer portal | ✅ Implemented & browser-tested | `/portal`. |
| SQL-like query console | ✅ Implemented | A deliberately small subset (see `docs/API.md`), available in dashboards and as `POST /v1/query`. |
| v0.2 → v0.3 migration | ✅ Implemented & tested | Non-destructive, verified; see `MIGRATION-v0.2-to-v0.3.md`. |

## First run (no v0.2 needed)

v0.3 is a complete project on its own; you do **not** need v0.2 or the migration to start fresh.
1. Install Node.js 20 or newer (`node --version`). There is nothing to `npm install`.
2. Unzip, open a terminal in `barkalmo-db-v0.3`, then (Linux/macOS):
   ```bash
   cp .env.example .env            # then edit .env: set ADMIN_PASSWORD (14+ chars) and JWT_SECRET (32+ random chars)
   set -a; . ./.env; set +a
   npm start
   ```
   Windows PowerShell: set `$env:ADMIN_EMAIL`, `$env:ADMIN_PASSWORD`, `$env:JWT_SECRET`, `$env:DATA_DIR="./data"` and run `npm start`.
3. Open **http://localhost:3000** → sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` (administration dashboard).
4. Open **http://localhost:3000/portal** → *Create an account*. Email sign-ups must **confirm their email**: locally the confirmation email is printed in the terminal where `npm start` runs (`MAIL_TRANSPORT=console`) — open the link in it, then sign in. (Set `REQUIRE_EMAIL_CONFIRMATION=false` to skip this for quick local testing.) With the default `REGISTRATION_MODE=approval`, also approve the new organization in the admin dashboard → *Organizations*; or set `REGISTRATION_MODE=open`.
   *Continue with Google / GitHub* buttons appear once you set the provider's client ID and secret (see `docs/AUTH.md`). In production you must also configure a real mail provider (SMTP or Resend) and `PUBLIC_URL` — the server refuses to start otherwise.
5. In the portal: *Create project* → *Create key* (copy it, it is shown once) → try the quick-start snippet or the *Query console*.

**Sessions and refresh:** every page has its own URL (`#/projects/prj_…`, `#/storage`, …), so refreshing, bookmarking or using the Back button returns to the same page.
You stay signed in across refreshes (the 8-hour session token is kept in the tab's `sessionStorage`); a temporary server/network error shows a *Try again* screen instead of signing you out; only an expired/invalid session returns you to the sign-in page, and after signing in you land on the page you asked for.
Closing the tab ends the session (deliberate, safer than `localStorage`; it can be changed if you prefer "remember me" across browser restarts).

## Quick start (local, developer commands)

```bash
cp .env.example .env          # edit ADMIN_PASSWORD and JWT_SECRET
set -a; . ./.env; set +a
npm start                      # http://localhost:3000  (admin dashboard)  /portal (developers)
npm test                       # full automated suite
npm run check                  # syntax checks (JS, Python; PHP only if php is installed)
npm run verify:recovery        # crash / PITR / compaction / migration self-check in a temp dir
```

## Configuration

Existing v0.2 variables keep their names: `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET`, `CORS_ORIGINS`, `MAX_BODY_BYTES`, `DATA_DIR`, `PORT`.
New in v0.3 (all optional; see `.env.example`): `REGISTRATION_MODE` (`approval` default / `open` / `closed`), `TRUST_PROXY_HOPS`,
`METRICS_TOKEN`, `DEFAULT_LIMITS_JSON`, `WAL_SEGMENT_BYTES`, `MIN_FREE_BYTES`, `AUTO_SNAPSHOT_MINUTES`, `AUTO_PRUNE`, `SNAPSHOT_RETENTION`,
`WAL_ALLOW_CORRUPT_SKIP`.

Default plan limits (override per organization in the dashboard or with `DEFAULT_LIMITS_JSON`): 5 projects, 10 active keys/project,
50,000 documents, 100 MB, 50,000 requests/day, 300 requests/minute per key.

## Architecture

```
DATA_DIR/
  FORMAT                 data-format marker (v0.3 = 3)
  LOCK                   single-process guard
  wal/wal-<firstLsn>.log checksummed JSON-lines, fsync'd before every acknowledgement; rotated by size
  snapshots/snap-<lsn>/  manifest.json + data.jsonl.gz (SHA-256-verified)
  indexes/idx-*.bt       copy-on-write B+trees (derived data; rebuilt when they might be behind the WAL)
  indexes/state.json     checkpoint: "indexes are consistent up to LSN n"
  restores/<name>/       point-in-time restores (complete data directories)
```
* Documents live **in memory**; durability = WAL (+ snapshots). Indexes are on disk; after a clean stop they are trusted
  (verified by checksum walk); after a crash only indexes of collections written since the last checkpoint are rebuilt.
* All tenant metadata (orgs, users, projects, keys, usage, audit) is stored in the reserved engine project `_sys`, so it gets the
  same WAL/snapshot/PITR protection. A customer API key resolves to exactly one project and can never address `_sys`.
* API keys keep the v0.2 format and SHA-256 hashing, so migrated v0.2 keys keep working.

## Verification performed on this build

* `npm test`: **128 automated tests, all passing** (B-tree, engine, crash, SQL, fuzz, API, authentication/email/OAuth, mailer, SDKs, migration, process lifecycle).
  Includes a real `kill -9` test, a migration test that uses the *actual v0.2 engine* to create the source data, and a Python SDK run.
* `npm run verify:recovery`: 10/10 checks. `npm run doctor` = pre-deployment checklist for your real credentials.
* Browser test (`scripts/ui-smoke.mjs`, needs Playwright, optional): 59/59 in headless Chromium, zero CSP violations, including refresh/Back/deep links, email sign-up + confirmation + resend + forgot/reset, Google/GitHub/Barkalmo sign-in against a local mock provider, SQL scripts/history/saved queries, and the AI assistant (consent, approval cards, error fixing, project diagnosis) against a local mock of the Anthropic API.
* Fuzzing: 60,000 random SQL statements → no unexpected exceptions; index results = full-scan results on 3,000 random predicates.
* **Not verified:** real Google/GitHub/SMTP/Resend/Anthropic/barkalmo.co.ke integration (only local mocks were available); PHP SDK execution; behavior on Render itself; Firefox/Safari/mobile browsers; load/soak testing; any third-party security review.

Measured on the build sandbox (not Render; disk speed differs): ~2,000 durable single-document writes/s, ~16–19k docs/s in 100-doc batches,
0.03 ms indexed lookup, 100k small documents → ~225–340 MB RSS, snapshot 0.4 s, clean restart ~1 s.

## Known limitations (please read)

Status key: ✅ resolved in this build · 🛠 mitigated (a tool/guard exists, but the limit remains) · ⛔ remains.

**Capacity & performance**
* ⛔ **All documents are held in RAM** (measured ≈ 20–30× the JSON size for small documents). A 512 MB instance holds on the order of 100–150k small documents. 🛠 A **memory guard** now refuses writes (HTTP 503 `MEMORY_LOW`; reads and `/health` keep working) at 85 % of the container limit (or `MAX_MEMORY_MB`) instead of letting the process be OOM-killed into a restart loop; Admin → Overview and `/metrics` show it. If the data no longer fits in RAM at startup, upsize the instance.
* ⛔ **Single node, single process. No replication, no failover, no horizontal scaling.** A crash or redeploy means a short outage (recovery ≈ 1 s per 100k documents).
* ⛔ Snapshots, compaction, PITR, index rebuilds and startup recovery are **synchronous and block the event loop** (≈ 0.4 s per 100k documents; grows linearly). Run them off-peak. 🛠 Shutdown now drains in-flight requests (up to 8 s) before closing.
* ⛔ Rate-limit windows and daily counters are in memory per process; counters are flushed every 30 s (up to 30 s of metering can be lost in a crash).

**Storage, backup & recovery**
* 🛠 Snapshots/PITR live on the **same disk** as the data. ✅ You can now **download a verified backup** (Admin → Storage → *Snapshot & download backup*, or `GET /admin/storage/snapshots/:id/download`) and restore it anywhere with `scripts/restore-from-backup.js`. ⛔ Nothing pushes backups off-site automatically: schedule the download yourself (and use Render disk snapshots). Backups contain everything including password hashes; treat them as secrets.
* ⛔ After an unclean shutdown, indexes of recently-written collections are rebuilt (time ∝ collection size).
* ⛔ PITR restores the control plane too: in a restored copy, keys revoked *after* the target time are active again. Switching to a restore is manual.
* ⛔ Timestamp targets rely on the server clock being monotonic.
* ✅ Index files compact automatically (when a file exceeds `max(32 MB, 4× live size)`).
* ⛔ There is **no downgrade tool**: after cutover, data written in v0.3 does not flow back to v0.2.
* ✅ The audit log (365 days) and usage history (400 days) are now pruned automatically (`AUDIT_RETENTION_DAYS`, `USAGE_RETENTION_DAYS`).

**Query & data model**
* ⛔ Indexes: top-level fields only, primitive values (string ≤ 400 chars, number, boolean, null), single field. No compound/sparse/full-text indexes.
* ⛔ SQL subset only: no joins, GROUP BY, or aggregates other than `COUNT(*)`; `LIKE` is case-sensitive, ≤ 200 chars and ≤ 4 `%`; `ORDER BY` sorts in memory (≤ 100k matches); `UPDATE`/`DELETE` need `WHERE` and touch ≤ 100 documents.
* ⛔ Behavior changes vs v0.2 (only relevant if you ever migrate): same-type range comparisons; unknown `where` operators return 400; specific HTTP status codes; reserved REST names `collections`, `transactions`, `query`.

**Accounts, email & security**
* ✅ **Email enumeration closed**: with confirmation required, signing up with an address that already has an account returns the same response as a new sign-up (the owner gets an "already have an account" email).
* ✅ **Email retry queue**: undeliverable confirmation/reset emails are retried after 1, 5, 15, 60 minutes and 4 hours (give up after 5 attempts / 24 h; audit event `email.gave_up`). ⛔ No bounce handling.
* ✅ Two simultaneous Google/GitHub sign-ins (two tabs) now both work.
* ✅ Admin sessions end when `ADMIN_PASSWORD` changes (no `JWT_SECRET` rotation needed). Customer sessions end on password change/reset.
* ✅ Admin lists are paginated with exact totals (no silent 500 cap).
* 🛠 **Proxy/IP awareness**: set `TRUST_PROXY_HOPS=1` on Render; **Admin → Overview → Deployment checks** (and `GET /admin/diagnostics`) shows what address the app sees and warns if the setting is wrong. I could not verify Render's proxy headers from here, so confirm after the first deploy.
* ⛔ One organization per user; no MFA/2FA; no CAPTCHA (rate limits only); no change-email, account deletion or provider-unlink screens; no invitations (an owner/admin creates members with a temporary password). See `docs/AUTH.md`.
* ⛔ Sessions are 8-hour JWTs with no per-token blocklist (password changes invalidate them via a session version).
* ⛔ CORS is permissive when `CORS_ORIGINS` is empty (the Render blueprint sets it). Project API keys are server secrets; never ship them in browser/mobile code.
* ⛔ Own implementations of the router/JWT/scrypt wiring are tested but have had no external review or penetration test.

**AI assistant & Barkalmo platform (new)**
* 🛠 The assistant is tested against a mock only. It can be wrong; in the default mode it cannot change data without your click. No streaming, one conversation per user and project, paste-only attachments, no money-based spend cap (set one at Anthropic). Conversations are stored (30 days) and sent to Anthropic when you use it: see `docs/AI.md` (privacy).
* ⛔ **Barkalmo Digital Platform sign-in needs the platform to expose OIDC/OAuth endpoints**; I do not know its real API. See `docs/BARKALMO-SSO.md` and the open questions in `docs/BACKLOG.md`.
* ⛔ SQL still has no JOIN/GROUP BY/aggregates; scripts are not atomic.
* 📦 **Everything not done yet is archived in `docs/BACKLOG.md`** (owner and next step for each item).

**What I could not verify from the build environment (use `npm run doctor`, CI and the post-deploy checklist)**
* 🛠 Real Google/GitHub sign-in and real email delivery: `npm run doctor` checks your real SMTP login, Google/GitHub client ID + secret and can send a test email. One manual sign-in with real accounts after deployment is still required.
* 🛠 The **PHP SDK** and the **Docker image build** were never executed here: `.github/workflows/ci.yml` lints and live-tests the PHP SDK and builds + health-checks the Docker image on your first push. Treat a red CI as a real signal.
* ⛔ Behavior on Render itself, Firefox/Safari/mobile browsers, load/soak testing.

## Project layout
`src/` engine, B-tree, SQL, control plane, server · `public/` dashboards · `sdk/` JS/Python/PHP · `scripts/` migration, recovery check, syntax check, UI smoke ·
`test/` suite · `docs/` API, operations, auth, AI assistant, Barkalmo SSO, **Render deployment guide**, **BACKLOG (archive of open items)** · `rollback/v0.2/` untouched v0.2 + `MANIFEST.sha256` · `render.yaml`, `Dockerfile`.
