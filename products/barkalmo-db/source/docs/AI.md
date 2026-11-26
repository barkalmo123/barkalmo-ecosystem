# AI assistant in the SQL console

A chat panel next to the SQL editor (Developer portal → project → *SQL console*). It debugs SQL, writes and explains queries, diagnoses the whole integrated project, and — only with your permission — makes changes for you.
It uses the Anthropic Messages API with tool use. **It is off until the server has `ANTHROPIC_API_KEY`.**

> **Honest status:** the complete flow is tested against a *local mock* of the Anthropic API (`test/ai.test.js`, 13 tests, plus the browser run). It has **not** been run against the real API or a real model from the build environment. `npm run doctor` checks your real key *and* model name with a 1-token call. Run it, then try the panel once on a test project.

## What it can do
| Ask | What the assistant does |
|---|---|
| "Why does this SQL fail?" / **Ask the AI to fix this** on any failed statement | explains the error in the Barkalmo dialect (no JOIN/GROUP BY…), verifies a corrected statement with a read query |
| "Explain / optimize / convert from MySQL or Postgres" quick buttons | rewrites to the supported dialect and says what is not supported |
| "Suggest indexes" | looks at collections and recent statements, proposes `CREATE INDEX` statements |
| **"Diagnose my project"** (also on the *Project health* card) | calls `get_project_health` + `get_recent_errors`: limits vs usage, API keys and **which SDK/client calls with them**, grouped API errors (404/409/quota/rate-limit…), collections without indexes, engine state — then explains the root cause and the fix. For causes on your side (your app code) you can **attach logs/code** |
| "Add/update/delete…" | proposes the SQL; you approve; it runs and reports the real result |

Everything the assistant does is also available without AI: *Project health & integration* card, scripts, history, saved queries.

## You are always in control: permission modes (chosen per user)
| Mode | Behaviour |
|---|---|
| **Read-only** | never changes anything; shows the SQL for you to run |
| **Ask before every change** (default) | each change appears as an **approval card showing the exact SQL**; nothing runs until you click *Approve and run* (or *Deny*) |
| **Auto-run safe changes** | INSERT / UPDATE / CREATE INDEX run directly; **DELETE and API-key revocation always still ask** |

* **Viewers can never change anything** through the assistant (forced read-only). Developers/admins/owners can use all modes.
* All of this is enforced **on the server** (`src/ai.js`), not by the model: even a manipulated model cannot exceed the mode, role, quota, or the 100-row mutation cap. Tested, including a simulated prompt-injection.
* The assistant can only act inside **your current project**. It cannot see other projects or the control plane (accounts, keys, hashes). It cannot create or read API keys; revoking one needs your approval each time.
* Scripts run by the assistant go through the same quotas, audit trail (`ai.action`, `ai.write`) and appear in your SQL history marked `[AI]`.

## Privacy and data sent to the AI provider
* **Consent first:** nothing is sent until you press *I understand — enable the assistant* (withdrawable via the API; `POST /account/ai/consent {accept:false}`).
* **What is sent:** your messages and attachments, the project's schema (collection/field names, types, indexes), optionally sample documents, your first name/role/preferences, and the *results of queries the assistant runs*.
* **Masked:** values of fields whose names look sensitive (`password`, `token`, `secret`, `api_key`, `hash`, `authorization`, card numbers…) are replaced by `[redacted]`; long strings and big results are truncated (max 50 rows per query). API keys, password hashes and the control plane are never sent.
* **Settings → "Let the assistant read row values"** off = only `COUNT(*)`, `SHOW`, `EXPLAIN` (and no sample documents in the prompt).
* **Organization kill switch:** owners/admins can switch the assistant off for the whole organization (`PUT /account/ai/organization`); administrators can also set `aiMessagesPerDay` to 0 for an organization.
* **Retention:** conversations are stored in the database (per user and project, private to that user) and deleted after `AI_CHAT_RETENTION_DAYS` (30) or when you press *Clear*. They are included in backups.
* Whatever you send is processed by Anthropic under *your* agreement with them. Do not paste secrets. Add this to your own privacy policy.

## Personalization
Per user: answer language, explanation level (beginner / balanced / expert), free-text notes ("I build a PHP shop"), data-access and permission defaults. The assistant also knows your name and role, your organization's plan (including Barkalmo membership), the project's schema and your last console statements, and keeps a private per-project conversation history.

## Cost and abuse controls
Daily messages per organization (`aiMessagesPerDay`: 100 default, 300 for Barkalmo members; admin can change per organization), 10 messages/minute/user, 2048 output tokens per answer (`AI_MAX_TOKENS`), at most 8 tool calls per message, 8000-character messages, ≤ 3 attachments of ≤ 20,000 characters. Token usage per organization per day is recorded. **There is no money-based budget cap** — watch your Anthropic usage dashboard and set a spend limit there.

## Configuration
| Variable | Notes |
|---|---|
| `ANTHROPIC_API_KEY` | enables the assistant. Keep it in Render's environment only |
| `AI_MODEL` | default `claude-sonnet-5-5`. **Check it with `npm run doctor`**; set a model your account can use |
| `AI_MAX_TOKENS` | default 2048 |
| `ANTHROPIC_BASE_URL` | default `https://api.anthropic.com` (must be https in production) |
| `AI_CHAT_RETENTION_DAYS` | default 30 |

## API (customer session)
`GET /account/ai/status` · `POST /account/ai/consent` · `PUT /account/ai/preferences` · `PUT /account/ai/organization` ·
`GET|POST|DELETE /account/projects/:id/ai/chat` · `POST /account/projects/:id/ai/decide {decisions:[{id,approve}]}` · `GET /account/projects/:id/health`

## Limitations
* No streaming (the answer appears when complete); one rolling conversation per user and project; paste-only attachments (no file upload); no AI in the admin dashboard.
* Debugging data is limited to what the server sees: API errors **since the server last started** (kept in memory), key usage, SDK header, schema. It cannot read your application's source code or logs unless you attach them.
* The model can still be wrong. It cannot change data without your approval in the default mode, but review SQL before approving — especially UPDATE/DELETE.
* Prompt-injection defences (labelled untrusted data, server-side permissions) reduce but do not eliminate risk; they make sure injected text cannot act without a human click.
