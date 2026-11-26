# Changelog

## 0.3.0
**Storage**: disk-backed copy-on-write B+tree indexes (auto-compacting, verified at startup); segmented WAL with LSN, timestamps and gap/corruption detection
(torn tail truncated, mid-log corruption refused); gzip SHA-256 snapshots; compaction (dry-run default, explicit prune); point-in-time restore into a new verified directory; `backup()`; process lock; disk-space guard.
**Platform**: customer registration and organizations with roles; developer API-key create/list/revoke/rotate (grace period, expiry, scopes); per-org/project limits; usage metering; audit log; `/metrics`; admin password reset.
**Query**: SQL-like console (`SELECT/INSERT/UPDATE/DELETE/CREATE INDEX/SHOW/EXPLAIN`) with an index planner; `POST /v1/query`.
**Clients**: JavaScript, Python and PHP SDKs; rebuilt admin dashboard; new developer portal (strict CSP, no inline scripts).
**Dashboards**: URL-hash routing (refresh, Back and bookmarks keep the page); sessions survive refresh; transient errors no longer sign the user out; expired sessions explained on the sign-in page; deep links survive login.
**Authentication**: email + password sign-up with mandatory email confirmation before first sign-in; forgot/reset password; sign-in with Google (OIDC) and GitHub (OAuth 2.0, PKCE, state, nonce); safe account linking; SMTP / Resend / console mail transports; exact session invalidation on password change; admin tools to confirm an email or set a password.
**Deployment hardening**: downloadable verified backups + restore tool; memory guard (503 instead of OOM crash loops); automatic email retry queue; enumeration-proof sign-up; multi-tab OAuth; audit/usage retention; paginated admin lists; admin sessions tied to ADMIN_PASSWORD; deployment-checks card and `/admin/diagnostics`; access log (no query strings); graceful drain on shutdown; `RENDER_EXTERNAL_URL` fallback; `npm run doctor`; GitHub Actions CI (Node 20/22, PHP lint + live smoke test, Docker build + /health).
**AI & console**: AI assistant in the SQL console (consent, three permission modes, per-action approval, masking, quotas, personalization, project diagnosis via health report + API error log + SDK detection); multi-statement SQL scripts, run-selection, history, saved queries; project health report.
**Barkalmo Digital Platform**: generic OIDC provider (discovery, userinfo, nonce, PKCE), member perk (free storage + per-course bonus), connect-account flow for any provider; `doctor` checks for Anthropic and the platform.
**Migration**: `scripts/migrate-v0.2-to-v0.3.js` (non-destructive, verified, dry-run).
**Changed from v0.2**: zero npm dependencies (express/helmet/jsonwebtoken/bcryptjs/express-rate-limit replaced by built-ins); strict same-type range comparisons; unknown where-operators → 400;
specific HTTP status codes; reserved REST names; unknown GET paths return 404 (no SPA fallback); admin tokens use a new claim format (re-login required); stats keys extended (v0.2 keys kept).
**Security fixes found and fixed during the v0.3 build**: crash on malformed request URLs; prototype pollution through SQL/where field names (`__proto__`); LIKE backtracking guard; index file growth.
