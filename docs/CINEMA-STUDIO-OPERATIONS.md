# Barkalmo Cinema Studio — operations and release gates

Cinema Studio is a first-party Barkalmo ecosystem module. It uses the central Supabase identity, the ecosystem PostgreSQL pool, the ecosystem API gateway and private object storage. Do not create a separate login, database, payment account or Render service for this module.

## Runtime foundation

- Account-owned projects and storyboards are stored through the central API.
- PDF, DOCX, text and Markdown briefs and PNG/JPEG/WebP references are uploaded to private storage, scanned with the shared Bouncer integration and parsed server-side where supported.
- Generation requests are idempotent scene batches. Each scene has a configurable duration and reserves credits atomically before any provider request.
- Separate fal image and video model adapters submit long-running inference jobs and validate provider queue URLs against `queue.fal.run`; each worker job carries its model key so image jobs cannot silently route through the video model.
- Worker leases prevent two Render instances from claiming the same job concurrently. Failed jobs release their reserved credits.
- Every generated scene asset must receive an explicit `safe` verdict from the configured output moderation service before download or private storage; `review`, `blocked`, malformed and unavailable moderation responses fail closed and release reserved credits. The provider NSFW signal is an additional rejection gate, not a replacement for moderation.
- Completed video scenes are concatenated into a final MP4 using FFmpeg and stored as a separate private asset. Image/poster projects retain their generated image assets.
- Project status, scene-job progress and short-lived signed download links are available through the authenticated API.
- Provider API keys and moderation tokens are server-side only.

## Required environment settings

Provider:
- `BARKALMO_CINEMA_FAL_API_KEY` — server-side fal API key with model submit/read permissions.
- `BARKALMO_CINEMA_FAL_VIDEO_MODEL_ID` — text-to-video endpoint; default `fal-ai/wan/v2.7/text-to-video`.
- `BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_MODEL_ID` — reference-to-video endpoint; default `fal-ai/wan/v2.7/reference-to-video`. This endpoint accepts reference image arrays for character/object continuity.
- `BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_IMAGE_FIELD` — reference-image array field; default `reference_image_urls`.
- `BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_DURATION_FIELD`, `BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_RESOLUTION_FIELD`, `BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_ASPECT_RATIO_FIELD` — optional reference-video input mappings; defaults are `duration`, `resolution`, and `aspect_ratio`.
- `BARKALMO_CINEMA_FAL_IMAGE_MODEL_ID` — text-to-image endpoint; default `fal-ai/nano-banana-2`.
- `BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_MODEL_ID` — image-edit/reference endpoint; default `fal-ai/nano-banana-2/edit`.
- `BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_FIELD` — image reference array field; default `image_urls`.
- `BARKALMO_CINEMA_FAL_IMAGE_PROMPT_FIELD`, `BARKALMO_CINEMA_FAL_IMAGE_ASPECT_RATIO_FIELD`, `BARKALMO_CINEMA_FAL_IMAGE_RESOLUTION_FIELD` — image input mappings; defaults are `prompt`, `aspect_ratio`, and `resolution`.
- `BARKALMO_CINEMA_FAL_PROMPT_FIELD`, `BARKALMO_CINEMA_FAL_DURATION_FIELD`, `BARKALMO_CINEMA_FAL_ASPECT_RATIO_FIELD`, `BARKALMO_CINEMA_FAL_REFERENCE_IMAGE_FIELD`, `BARKALMO_CINEMA_FAL_RESOLUTION_FIELD` — optional text-to-video field mappings; defaults are `prompt`, `duration`, `aspect_ratio`, no reference field, and `resolution`.
- `BARKALMO_CINEMA_FAL_AUDIO_URL_FIELD` and `BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_AUDIO_URL_FIELD` — optional model-specific driving-audio URL fields. Only HTTPS audio asset URLs are sent through these fields; descriptive sound direction stays in the prompt and is never misrepresented as an audio file. `BARKALMO_CINEMA_FAL_GENERATE_AUDIO_FIELD` — optional model-specific boolean field, disabled unless the chosen model supports it. Provider safety checks remain enabled by default: Wan video uses `enable_safety_checker=true`; Nano Banana 2 uses `safety_tolerance=2`. The corresponding `*_SAFETY_FIELD` variables may be changed only when the chosen model uses a different schema. Wan 2.7 generates matching background music when no driving audio URL is supplied; dialogue, ambience and sound direction are included in the scene prompt.
- Image quality uses the shared quality selector: 720p maps to 1K, 1080p maps to 2K, and 4K maps to 4K for Nano Banana 2.
- The selected endpoints and their schemas must be validated against fal before activation. Wan 2.7 video endpoints have short per-clip limits (text-to-video up to 15 seconds; reference-to-video up to 10 seconds); long productions are assembled from multiple clips. For dialogue/lip-sync and stronger native audio generation, an administrator may instead configure Seedance 2.5 US endpoints: `bytedance/seedance-2.5/us/text-to-video` and `bytedance/seedance-2.5/us/reference-to-video`, with `BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_IMAGE_FIELD=image_urls` and `BARKALMO_CINEMA_FAL_GENERATE_AUDIO_FIELD=generate_audio`. Seedance 2.5 reference-to-video is billed at roughly $0.473/second at 720p and $1.164/second at 1080p on the current published price list; recalculate free/premium credit quotas before enabling it.

## Model cost and plan guardrails

The current recommended endpoints are Wan 2.7 text-to-video (`fal-ai/wan/v2.7/text-to-video`), Wan 2.7 reference-to-video (`fal-ai/wan/v2.7/reference-to-video`), Nano Banana 2 text-to-image (`fal-ai/nano-banana-2`) and Nano Banana 2 edit (`fal-ai/nano-banana-2/edit`). The adapter defaults are server-side only; the fal key is never sent to the browser. Current official schemas: Wan 2.7 text-to-video accepts 2–15 second clips; reference-to-video accepts 2–10 second clips and a `reference_image_urls` array; Nano Banana 2 edit accepts `image_urls`, `aspect_ratio` and `resolution`.

At the current published fal prices, Wan 2.7 is approximately USD $0.10 per generated second at 720p and $0.15 per second at 1080p. Nano Banana 2 is approximately $0.08 per image at 1K, with higher resolutions billed at a multiplier. These prices can change; verify the model pricing page before enabling customer billing. Official references: https://fal.ai/models/fal-ai/wan/v2.7/text-to-video, https://fal.ai/models/fal-ai/wan/v2.7/reference-to-video, https://fal.ai/models/fal-ai/nano-banana-2, https://fal.ai/models/fal-ai/nano-banana-2/edit, https://fal.ai/pricing.

The migration seeds 500 free monthly credits, 100 credits per generated video second, and 100 credits per image. This means the default free allowance covers up to five seconds of video or five 1K still images per month, subject to the ten-second project cap. Premium remains disabled until an administrator sets a KES price and a credit allowance that covers provider costs, payment fees, moderation, storage and margin. Do not activate the 7,200-second premium ceiling without recalculating the price against the selected model and resolution.


Private storage:
- By default, Cinema Studio reuses Barkalmo's existing private website-asset S3 configuration: `BARKALMO_WEBSITE_ASSET_S3_ENDPOINT`, `BARKALMO_WEBSITE_ASSET_S3_REGION`, `BARKALMO_WEBSITE_ASSET_S3_BUCKET`, `BARKALMO_WEBSITE_ASSET_S3_ACCESS_KEY_ID`, `BARKALMO_WEBSITE_ASSET_S3_SECRET_ACCESS_KEY`, `BARKALMO_WEBSITE_ASSET_S3_FORCE_PATH_STYLE`, and `BARKALMO_WEBSITE_ASSET_BUCKET_PRIVATE=true`.
- Cinema files use a separate `cinema-assets/` key prefix inside the same private bucket; existing website files are not overwritten.
- Optional `BARKALMO_CINEMA_S3_ENDPOINT`, `BARKALMO_CINEMA_S3_REGION`, `BARKALMO_CINEMA_S3_BUCKET`, `BARKALMO_CINEMA_S3_ACCESS_KEY_ID`, `BARKALMO_CINEMA_S3_SECRET_ACCESS_KEY`, `BARKALMO_CINEMA_S3_FORCE_PATH_STYLE`, and `BARKALMO_CINEMA_S3_BUCKET_PRIVATE=true` override the shared settings as a complete, separate private configuration.
- `BARKALMO_CINEMA_WORKER_INTERVAL_MS` — optional, 5,000–300,000 ms.
- `BARKALMO_CINEMA_CREDITS_PER_SECOND` — optional positive cost policy, default 100 credits per second at 720p.
- `BARKALMO_CINEMA_1080P_CREDIT_MULTIPLIER` — optional high-resolution cost multiplier, default 1.5.
- `BARKALMO_CINEMA_CREDITS_PER_IMAGE` — optional still-image cost, default 100 credits per image.
- `BARKALMO_CINEMA_MIN_SCENE_SECONDS` — optional, 1–15 seconds, default 2 for Wan 2.7 video endpoints. `BARKALMO_CINEMA_MAX_SCENE_SECONDS` — optional, between the configured minimum and 120 seconds, default 10.
- `BARKALMO_CINEMA_FFMPEG_PATH` — optional explicit FFmpeg binary path; otherwise the `ffmpeg-static` package is used.

Cancellation and retries:
- Users can cancel a reserved job before provider submission or request cancellation of a queued/running fal job through its trusted `cancel_url`.
- Credits are released immediately only when the provider confirms that the job was removed from the queue. For an in-progress cancellation request, credits remain reserved until the worker observes the provider's final outcome; a completed output is still billed.
- A job whose provider submission is in flight but whose request ID has not yet been persisted is not cancelled automatically. The API returns `CANCELLATION_NOT_SAFE` rather than refunding while a provider request may still be running.
- fal queue workers already retry transient runner failures. The application does not blindly resubmit ambiguous network failures, because doing so could create duplicate billable generations.


Output moderation:
- Review `docs/CINEMA-MODERATION-OPTIONS.md` for the current self-hosted OpenModerate candidate and deferred Azure F0 option. Neither is approved or deployed; production remains fail-closed until a measured moderator is configured.
- `BARKALMO_CINEMA_MODERATION_URL` — HTTPS endpoint implementing the contract in `CINEMA-MODERATION-CONTRACT.md`.
- `BARKALMO_CINEMA_MODERATION_TOKEN` — server-side bearer token.

Uploads also require the shared `BARKALMO_WEBSITE_ASSET_SCANNER_URL` and `BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN` settings to point to the approved Bouncer service.

Do not store provider credentials in Supabase tables, source code, browser storage or public build variables.

## Recommended fal model profiles

The adapter is model-neutral, but the current recommended starting profile is:
- Text-to-video: `fal-ai/wan/v2.7/text-to-video` with `prompt`, `duration`, `aspect_ratio` and `resolution` fields.
- Image-guided video: `fal-ai/wan/v2.7/reference-to-video` with the configured `reference_image_urls` array, `prompt`, `duration`, `aspect_ratio` and `resolution` mappings. Validate the current endpoint schema against fal before enabling it.
- Still images: `fal-ai/nano-banana-2` with `prompt`, `aspect_ratio` and `resolution`; reference edits use `fal-ai/nano-banana-2/edit` and the `image_urls` array.

The profiles above now match the code-level defaults in the Cinema API. Do not switch a model or input-field mapping without updating the matching server configuration and provider contract tests.

These are the code-level default model IDs and can be overridden through environment settings. They are not active until the fal API key, private storage and moderation service are configured. Validate the exact model schemas, output behavior and costs in the Barkalmo fal account before enabling production. Text-to-video can auto-generate matching background music when no audio URL is supplied; image-guided video inherits its aspect ratio from the uploaded first-frame image, and a dedicated soundtrack upload/mix workflow remains a release gate. Wan 2.7 currently advertises 2–15 second clips, 720p/1080p output and usage pricing around USD 0.10/second at 720p and USD 0.15/second at 1080p; provider prices can change. A two-minute 1080p production could therefore cost roughly USD 18 in raw video generation alone, before moderation, storage, retries and Barkalmo's margin. Configure credit grants and plan prices against measured costs; do not enable the default premium plan without an approved price.

## User content and likeness consent

- Before generation, the workspace requires the user to confirm they own or have permission to use uploaded scripts and reference media, and that prompts/files may be processed by Barkalmo's configured generation and moderation providers.
- Real-person likeness and voice authorization is a separate declaration. Documentary-style real-world rendering is blocked unless the user confirms authorization.
- Keep user uploads private in the existing S3-compatible bucket; do not expose public object ACLs. Only signed URLs with short expiry are passed to the provider for reference inputs.
- Do not treat a checked consent box as proof of identity or legal rights. Retain the consent event with the generation request for audit and abuse handling.

## Render runtime requirement

- Cinema Studio's polling generation loop runs inside the existing `barkalmo-ecosystem-api` process. It does not create a separate app or a separate database.
- The current Render API service is on the Free compute plan. Do not enable production on Free: Render spins down a Free web service after 15 minutes without inbound HTTP/WebSocket traffic, so queued generation jobs stop being polled while the service sleeps. Free instances are intended for testing, not production.
- Upgrade the existing API service to an always-on paid compute plan before setting `BARKALMO_CINEMA_PRODUCTION_ENABLED=true`. After upgrade, run a representative long-form FFmpeg assembly test and verify memory, CPU, temporary-disk and S3 upload behavior. The smallest paid instance may still be too small for long-form assembly; choose capacity from measured tests.
- Do not create a second Cinema Studio app or another database. Keep the worker loop embedded in the existing ecosystem API unless measured load later justifies a separately managed worker within the same ecosystem architecture.

## Premium checkout and payments

- Checkout reuses the existing verified, enabled, default Paystack payment account from `billing_private.platform_payment_accounts`; provider credentials remain AES-256-GCM encrypted.
- The `mpesa_till_stk` method starts a Paystack M-PESA charge for a customer phone number. The `paystack_checkout` method starts a hosted card checkout.
- Configure the Paystack webhook to call `/api/v1/cinema/payments/paystack/webhook`. The endpoint verifies the HMAC signature, verifies the transaction with Paystack, checks the expected amount/currency/reference, and only then activates the account entitlement.
- `BARKALMO_PAYMENT_CREDENTIALS_ENCRYPTION_KEY` must be configured in the central API environment. `BARKALMO_CINEMA_PAYSTACK_CALLBACK_URL` optionally overrides the browser return URL.
- Paystack M-PESA is a one-time payment channel; renewals are manual rather than automatic recurring debits. Bank transfers to Barkalmo's Equity account are not yet connected to this checkout flow and must not activate a plan automatically.

## Database

Review and apply both migrations, in timestamp order, to the intended Barkalmo Supabase project only after a database backup and schema review:
- `supabase/migrations/20261216120000_cinema_studio_foundation.sql`
- `supabase/migrations/20261216130000_cinema_studio_billing_entitlements.sql`

The second migration adds plan billing fields, account entitlements and the private Paystack checkout/webhook records. Do not apply either migration to HR or any other database.

## Remaining production gates

1. Choose and validate the exact fal video and image model IDs, input schemas, supported durations, resolutions, aspect ratios, audio and reference-image capabilities.
2. Configure a private S3-compatible bucket with encryption, access logging, lifecycle, backup and retention policies.
3. Select and contract an output moderation service implementing the fail-closed contract; verify it inspects the actual media and not only prompts.
4. Finish premium plan entitlements and connect credit purchases to the existing Barkalmo Paystack/M-Pesa and bank-payment workflows with verified webhooks and reconciliation.
5. Build super-admin screens for provider/model configuration, quotas, pricing, credits, moderation and job operations.
6. Add cancellation, retry policies, cleanup for abandoned uploads/temporary files, and operational alerts.
7. Test account isolation, duplicate submissions, worker restarts, provider outages, failed moderation, FFmpeg assembly, storage failures and large exports.
8. Run the complete repository test suite and production build, then verify Render preview deployment and health checks.
9. Keep the PR unmerged and production deployment untouched until explicitly approved.

## Consent and safety

- Fictional characters are the default.
- Real-person likenesses and voice replication require documented authorization from the person represented.
- Do not generate sexual content involving minors, non-consensual intimate imagery, impersonation for fraud, or deceptive synthetic evidence.
- Add a visible synthetic-media disclosure to exported content where appropriate.
- Store consent records and moderation decisions with the project/job audit trail.
