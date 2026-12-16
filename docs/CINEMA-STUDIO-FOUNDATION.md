# Barkalmo Cinema Studio — module foundation

## Product boundary
Cinema Studio is a first-party module inside the existing Barkalmo ecosystem. Canonical workspace route: `/digital/cinema-studio/`. It reuses central identity/SSO, ecosystem Supabase, shared object storage, payment infrastructure, audit and super-admin policy. It is not a separately deployed application or tenant database.

## User workflow
1. Submit prompt/script, optional PDF brief and optional reference image.
2. Configure production type, duration, aspect ratio, genre, language, cast/continuity, geography, weather, time of day, camera, realism and audio.
3. Produce a structured storyboard with per-scene timing.
4. Submit a generation job to a configured provider adapter.
5. Track job state, review generated assets, regenerate scenes, assemble/export.
6. Apply plan entitlements before generation and before download.

The initial workspace delivers the production brief and local storyboard planning UI. It explicitly disables rendering until a provider has been configured and verified; it must never claim that media was generated when no provider ran.

## Provider adapter contract
Implement providers behind a server-side adapter interface:
- `capabilities()`: supported media kinds, durations, aspect ratios, resolutions, audio, reference inputs and geographic controls.
- `estimate(request)`: cost/credit estimate and provider constraints.
- `submit(request, idempotencyKey)`: return provider job identifier.
- `status(providerJobId)`: queued/running/succeeded/failed plus progress.
- `result(providerJobId)`: private output asset references and metadata.
- `cancel(providerJobId)`: cancel if provider supports it.

Provider secrets are server-only environment variables or encrypted admin-managed secrets. Never return keys to browsers or store them in client-side code. Model/provider capability must be explicit; do not promise photorealism, exact duration, lip-sync, sound or 4K unless the selected provider supports it.

## API contract to implement
- `POST /api/v1/cinema/projects`: create an account-owned project and store guidance metadata.
- `POST /api/v1/cinema/projects/:id/brief`: upload PDF/script/reference files through the ecosystem's private storage pipeline; validate MIME, size, malware scan and ownership.
- `POST /api/v1/cinema/projects/:id/storyboard`: parse brief and return editable scene/timeline JSON.
- `POST /api/v1/cinema/generations/estimate`: resolve provider and quote credits/cost.
- `POST /api/v1/cinema/generations`: authorize plan, reserve credits/payment, create idempotent job and enqueue provider work.
- `GET /api/v1/cinema/generations/:id`: owner-scoped status.
- `POST /api/v1/cinema/generations/:id/cancel`: owner-scoped cancellation.
- `GET /api/v1/cinema/projects/:id/assets`: owner-scoped asset metadata and short-lived signed URLs.
- `GET /api/v1/cinema/admin/settings` and `PUT /api/v1/cinema/admin/settings`: super-admin only; provider enablement, allowed models, quotas, free limits, prices, premium plans, retention and moderation rules.

All routes require central authenticated identity except explicitly public capability/marketing metadata. Admin routes must use central authorization and return 404 to unauthorized users, matching ecosystem policy.

## Data model proposal
Use ecosystem Supabase migration conventions and existing account IDs:
- `cinema_projects`: owner, title, type, prompt, settings, state, timestamps.
- `cinema_project_files`: project, private storage key, MIME, scan state, source role.
- `cinema_scenes`: project, ordinal, prompt, duration, settings, continuity reference.
- `cinema_generation_jobs`: project, scene, provider/model, provider job id, state, progress, idempotency key, reserved credits, cost estimate, error code.
- `cinema_assets`: project/job, private storage key, media type, duration, dimensions, size, metadata.
- `cinema_provider_configs`: provider/model identifiers, enabled/capability JSON, secret reference only; never plaintext API key.
- `cinema_plan_entitlements`: plan, free short-video limit, max duration, resolution, monthly credits, storage and download policy.
- `cinema_credit_ledger`: immutable reserve/consume/release/refund records linked to job and payment reference.

Add indexes for owner/time, job state, project scene order and idempotency key. Enforce row-level ownership; privileged provider/admin operations must run server-side. Keep generated media private by default and issue expiring signed links. Retention and deletion must be configurable.

## Billing and safety
Use existing Barkalmo payment adapter and pricing/checkout settings; no new payment processor. Reserve credits before submitting jobs, settle on success, release on failure/cancel, and prevent duplicate charges with idempotency keys. Free short-video limits and premium long-video access are admin-configurable, not hard-coded. Provide cost estimates and explicit confirmation for high-cost jobs.

Moderate prompts/uploads and generated outputs. Require authorization for identifiable real-person likenesses and voice cloning, label synthetic media where appropriate, reject deceptive impersonation and non-consensual intimate content, and retain audit events for administrative changes.

## Release gates
- Provider connected, credentials stored securely, capabilities tested end-to-end.
- Storage upload, malware scan, ownership, signed download and retention verified.
- Authenticated job queue, retries, idempotency, cancellation and webhook verification tested.
- Free/premium entitlements, checkout, refunds and admin audit tested.
- Cost limits, concurrency/rate limits, moderation and abuse controls enabled.
- Build and relevant tests pass; deploy only after explicit owner approval.
