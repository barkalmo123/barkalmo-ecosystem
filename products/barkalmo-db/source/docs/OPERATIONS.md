# Operations runbook (v0.3)

Nothing below is performed automatically against production. Every destructive step is manual and explicit.

## Routine
* **Health**: `GET /health` (Render health check). `readOnly` becomes non-null if the engine stopped accepting writes after an internal error (restart to recover from the WAL).
* **Monitoring**: scrape `/metrics` with `METRICS_TOKEN`. Alert on `barkalmo_disk_free_bytes`, `barkalmo_disk_low`, `barkalmo_read_only`, `barkalmo_process_rss_bytes` (documents are in RAM), `barkalmo_wal_bytes`, `barkalmo_snapshot_bytes`.
* **Disk guard**: writes are refused (`507`) when free space < `MIN_FREE_BYTES`.
* **Graceful shutdown**: SIGTERM flushes usage counters, checkpoints indexes and closes the engine (Render sends SIGTERM on deploy).

## Backups you can take off the server
* Admin → *Storage & recovery* → **Snapshot & download backup** (or `GET /admin/storage/snapshots/<id>/download` with an admin token) gives a `.tar` of one verified snapshot: all data and accounts.
* Restore anywhere: `node scripts/restore-from-backup.js --backup snap-000000000123.tar --to /var/data/restored` (refuses a non-empty destination, verifies the SHA-256 and counts, never overwrites). Then point `DATA_DIR` at it.
* **A backup you have never restored is not a backup:** rehearse a restore on your laptop before going live, then on a schedule.
* The archive contains password hashes and customer data: encrypt it and keep it off the server. Automating the download (cron + `curl -H "Authorization: Bearer <admin token>"`) is up to you; nothing is pushed off-site for you.

## Memory guard
Documents live in RAM. Writes are refused with `503 MEMORY_LOW` when RSS exceeds 85 % of the container limit (auto-detected) or `MAX_MEMORY_MB`, or when the JS heap exceeds 92 % of V8's limit (two consecutive readings). Reads and `/health` keep working. The Overview page and `barkalmo_memory_low` show it. Fix = bigger instance or less data. `MEMORY_GUARD=off` disables the automatic limit.

## Retention
Audit events older than `AUDIT_RETENTION_DAYS` (365) and usage rows older than `USAGE_RETENTION_DAYS` (400) are deleted automatically (checked every 10 minutes). Download the audit log first if you need a longer record.

## AI assistant operations
Cost: watch your Anthropic usage and set a spend limit there; the app limits messages per organization per day (`aiMessagesPerDay`) and tokens per answer. Conversations are stored for `AI_CHAT_RETENTION_DAYS` (30) and are part of backups. To switch the assistant off: unset `ANTHROPIC_API_KEY` (all), set an organization's `aiMessagesPerDay` to 0, or let the owner switch it off in the portal. Audit events: `ai.message`, `ai.action` (approved/denied), `ai.write`.

## Email queue
Failed confirmation/reset emails are retried automatically (see `docs/AUTH.md`). Persistent failures appear in the audit log (`email.send_failed`, `email.gave_up`) — fix the mail provider, then users can use *Resend confirmation*.

## Snapshots and compaction
* Snapshots: dashboard → *Storage & recovery* → *Create snapshot*, or `AUTO_SNAPSHOT_MINUTES`. Each is a full compressed copy of the data.
* **Compaction** = snapshot + compact index files + report of WAL segments/snapshots no longer needed. The dashboard/API default to **dry run**. Deleting requires untick *Dry run*, typing `PRUNE`, and confirming; the engine verifies retained snapshots first and refuses to prune if one fails.
* What pruning removes: WAL segments entirely older than the *oldest retained* snapshot, and snapshots beyond `retainSnapshots`. After pruning you can no longer restore to a point older than the oldest retained snapshot.
* `AUTO_PRUNE=false` is the default; with scheduled snapshots and no pruning the disk will fill over time — either prune deliberately or size the disk.

## Point-in-time recovery (build, then switch manually)
1. *Storage & recovery → Point-in-time recovery*: enter an LSN or a timestamp and a name. A complete verified data directory appears under `DATA_DIR/restores/<name>` (and `RESTORE.json`). The live DB is untouched.
2. To use it: **stop the service**, copy `DATA_DIR` (backup), set `DATA_DIR` to `…/restores/<name>` (or copy its contents to a new directory), start. The restored copy includes the control plane as of that moment (keys revoked later are active again — re-revoke).
3. The first start rebuilds indexes from the restored data.

## Recovery behaviour at startup
Newest valid snapshot → replay later WAL. A torn final record is truncated. A damaged record **followed by valid records** stops startup with `WAL corruption …` (data would otherwise be silently lost). Missing segment → `WAL gap`.
Last resort: back up the whole `DATA_DIR`, then start once with `WAL_ALLOW_CORRUPT_SKIP=true`; damaged transactions are skipped, a snapshot is written to pin the result, then **unset the variable**.

## Locking
`LOCK` prevents two processes writing one directory. A lock from another host or from the same pid is treated as stale (Render disks attach to one instance). If you are sure no process runs, delete `DATA_DIR/LOCK`.

## Secrets
Rotate `JWT_SECRET` to invalidate all sessions (including admin). Change `ADMIN_PASSWORD` and redeploy. Customer keys: revoke in the portal/dashboard; effect is immediate.

## Capacity checklist before real customers
RAM sized for ~25× the JSON data size · disk ≥ 3× expected data (WAL + snapshots + indexes) · off-site backup plan (not provided) · `TRUST_PROXY_HOPS` verified · `CORS_ORIGINS` set · `REGISTRATION_MODE=approval` · rehearsed restore.
