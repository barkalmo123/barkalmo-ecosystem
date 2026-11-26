# Archive: everything not done yet

*Snapshot of the project's open items at the end of the v0.3 build (20 November 2026). Nothing here is hidden elsewhere: the README's "Known limitations" is the short version of this list.*
Legend — **Who**: 🧑 needs you (credentials, accounts, decisions, real-world access) · 🤖 I can build it · ⛔ accepted design limit.

## A. Must be verified in the real world before launch (I could not do these from the build environment)
| # | Item | Why it is open | How to close it | Who |
|---|---|---|---|---|
| A1 | Real **Google** and **GitHub** sign-in | no internet in the build environment; only local mocks | create the OAuth apps (docs/AUTH.md), `npm run doctor`, sign in once with real accounts | 🧑 |
| A2 | Real **email delivery** (confirmation, reset, retries) | only a fake SMTP server / Resend mock | configure SMTP or Resend, SPF/DKIM/DMARC, `npm run doctor -- --send-test you@…`, register with a real address | 🧑 |
| A3 | Real **Anthropic** key, model name, assistant behavior | only a mock of the API | set `ANTHROPIC_API_KEY`/`AI_MODEL`, `npm run doctor`, use the panel on a test project; set a spend limit at Anthropic | 🧑 |
| A4 | **Barkalmo Digital Platform** sign-in against the real barkalmo.co.ke | I do not know its authentication API | provide OIDC endpoints per docs/BARKALMO-SSO.md **or** send me its auth details so I adapt the provider | 🧑 + 🤖 |
| A5 | **PHP SDK** has never run | no PHP runtime in the build environment | push to GitHub: CI lints it and runs `sdk/php/tests/smoke.php` | 🧑 (then 🤖 fixes) |
| A6 | **Docker image** build never run | no Docker in the build environment | CI job *Docker build + /health* on first push | 🧑 (then 🤖) |
| A7 | First **Render** deployment: disk path, `TRUST_PROXY_HOPS`, health check, domain, TLS | cannot access Render | docs/DEPLOY-RENDER.md §3–§6; Admin → Overview → *Deployment checks* | 🧑 |
| A8 | **Backup restore drill** on your own machine | needs a real backup of your real data | docs/OPERATIONS.md (download → `restore-from-backup.js`) | 🧑 |
| A9 | Independent **security review / penetration test** | none was possible | commission one before holding sensitive customer data | 🧑 |
| A10 | **Browsers**: only headless Chromium was tested | no Firefox/Safari/mobile available | manual pass on Firefox, Safari, Android/iOS | 🧑 |
| A11 | **Load / soak testing**, real-disk performance on Render | not done | run a load tool against a staging instance; watch memory and fsync latency | 🧑 + 🤖 |

## B. Features not built
### Platform integration (Barkalmo Digital Platform)
| # | Item | Note | Who |
|---|---|---|---|
| B1 | List / enroll in courses **inside** Barkalmo DB | only a link and the course count are used | 🧑 decision + platform API |
| B2 | Enrollment-change **webhooks** (live perk updates) | perk refreshes at the owner's next sign-in | 🤖 once the platform can call us |
| B3 | Sign in to the platform *with* a Barkalmo DB account (reverse SSO) | not requested in detail | 🧑 decision |
| B4 | **Unlink** a connected account / remove the perk screen | admin can adjust limits meanwhile | 🤖 |
| B5 | Paid plans and payments (Paystack / M-Pesa) beyond the free tier + member perk | no billing exists | 🧑 decision, 🤖 |

### AI assistant
| # | Item | Who |
|---|---|---|
| B6 | Streaming answers; multiple conversation threads; file upload attachments | 🤖 |
| B7 | AI in the **admin** dashboard (operator assistant) | 🤖 |
| B8 | Money-based budget caps / per-organization token caps (only message counts today) | 🤖 |
| B9 | Durable API error history (kept in memory since last restart) and uptime/alerting for the user's integration | 🤖 |
| B10 | Reading the user's repository/logs automatically (today the user pastes or attaches text) | 🧑 decision (privacy), 🤖 |

### SQL / data model
| # | Item | Who |
|---|---|---|
| B11 | `JOIN`, `GROUP BY` + aggregates (SUM/AVG/MIN/MAX), `DISTINCT`, aliases, subqueries | 🤖 (large) |
| B12 | Atomic multi-statement transactions (scripts run statement by statement) | 🤖 |
| B13 | Compound / nested-field / full-text indexes; field paths like `a.b` | 🤖 (large) |
| B14 | Import/export (CSV/JSON), result export, visual schema browser | 🤖 |

### Accounts & security
| # | Item | Who |
|---|---|---|
| B15 | MFA/2FA, CAPTCHA, change-email, account/organization **deletion**, invitations, multiple organizations per user | 🤖 (some need 🧑 decisions) |
| B16 | Admin-console SSO; admin token revocation list; API-key IP allow-lists; webhooks | 🤖 |
| B17 | Email bounce/complaint handling | 🤖 + provider webhooks |
| B18 | Browser-safe client keys (scoped, short-lived tokens) so SDKs can run in browsers | 🤖 |

### Operations
| # | Item | Who |
|---|---|---|
| B19 | **Automated off-site backups** (scheduled push to S3/Drive, encrypted) — today you download them | 🧑 target storage, 🤖 |
| B20 | Backups are not encrypted at rest by the app | 🤖 |
| B21 | Downgrade tool v0.3 → v0.2 (none exists) | 🤖 (only if needed) |
| B22 | OpenAPI spec, TypeScript types, async Python client, SDK AI helpers | 🤖 |

## C. Accepted design limits (⛔ — would need a different architecture)
* **All documents live in RAM** (≈ 20–30× JSON size). The memory guard prevents crash loops but cannot make data smaller.
* **Single node, single process**: no replication, failover or horizontal scaling.
* Snapshots, compaction, PITR, index rebuilds and startup recovery **block the event loop** while they run (≈ 0.4 s per 100k documents).
* Metering/rate-limit counters are in memory; up to 30 s of metering can be lost in a crash.
* Same-disk snapshots are not protection against losing the disk (use downloaded backups).
* PITR restores the control plane too (keys revoked later are active again in the restored copy); switching to a restore is manual.
* Own implementations of router/JWT/scrypt wiring (zero-dependency choice) without external review.

## D. Open questions for you (answers unblock items above)
1. How does **barkalmo.co.ke** authenticate users today (OIDC/OAuth? JWT? sessions)? Can it provide the endpoints in docs/BARKALMO-SSO.md?
2. Which page lists **courses** (set `BARKALMO_COURSES_URL`)? Does the platform expose course enrollments (per user)?
3. Is the member perk right (500 MB / 250k docs, +50 MB per course up to +250 MB)? Change with `MEMBER_*` variables.
4. Which Anthropic **model** should the assistant use, and what monthly spend cap do you want?
5. Where should **off-site backups** go (S3, Google Drive, another server)?
