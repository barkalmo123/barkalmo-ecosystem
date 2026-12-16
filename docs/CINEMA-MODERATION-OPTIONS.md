# Cinema Studio moderation options and decision

## Current decision

**Do not enable production moderation or generation yet.** The configured moderation endpoint and token remain absent, and the application must continue to fail closed. No customer media may be published without an explicit safe verdict from a moderator that examines the actual generated media.

## Candidate A — self-hosted OpenModerate (no per-call API fee)

OpenModerate is a recent Apache-2.0 open-source Python project that advertises local image and video analysis for nudity/sexual content, violence, gore, weapons, hate symbols, drugs, self-harm, alcohol and tobacco. Its video path samples frames and can return timestamped segments. It can be run as a REST service or Docker container, with model weights downloaded once and inference performed locally.

References:
- https://pypi.org/project/openmoderate/
- https://github.com/karammm/openmoderate-image-moderation

### Why it is not enabled immediately

- This ecosystem API is currently a Node.js service; OpenModerate is a Python runtime with substantial model weights (the project documents approximately 600 MB for its fast model and more for its accurate preset).
- The current Render API service is on the Free compute plan. Hosting inference in that same process/container would add memory, CPU, cold-start and disk pressure to an already FFmpeg-capable API. A second hosted service would introduce another deployment and resource cost, which is not approved.
- The project's published benchmark is relatively small (475 hand-reviewed images). Its reported category recall varies, with some categories notably weaker than others. This is not evidence of production-grade detection across every real-world cinematic scene, and it must not be treated as a definitive legal or safety classifier.
- A local model should be treated as a screening signal with calibrated thresholds, human review and an appeals path. It cannot reliably establish consent, identity, age, context, deepfake authenticity or legal rights.

### Safe proof-of-concept gate

A local-only CLI proof of concept has now been added at `tools/cinema-moderation-poc/`. It pins `openmoderate[video]==1.1.8`, provides a Dockerfile with FFmpeg, and documents image/video scanning and a benchmark protocol. It does not start an HTTP server, connect to the Cinema API, deploy to Render, or require production credentials. Build and run instructions are in that folder's README.

Before adopting it, run a non-production benchmark against a curated, appropriately licensed dataset containing safe look-alikes and representative unsafe examples. Measure per-category precision/recall, false positives, false negatives, video frame-sampling coverage, latency, peak RAM, CPU time and temporary-disk use. Do not store or circulate harmful benchmark images in ordinary development artifacts. Keep uncertain results in review; only a fully passed policy may be marked safe. The proof of concept must not add a separate paid Render service or trigger paid media generation. No model inference or accuracy/performance benchmark has yet been run as part of this repository change.

## Candidate B — Azure AI Content Safety F0 (deferred)

Microsoft documents an F0 free tier of 5,000 text/image moderation transactions per month. Its current Content Safety image API can inspect individual frames; video moderation is not a direct Content Safety API feature, so a pipeline must extract representative frames and submit them for image moderation. Azure's current documentation lists a maximum image size of 4 MB.

References:
- https://learn.microsoft.com/en-us/azure/ai-services/content-safety/
- https://learn.microsoft.com/en-us/azure/ai-services/content-safety/region-availability
- https://learn.microsoft.com/en-us/azure/ai-services/content-moderator/content-moderator

This option remains deferred because the account's payment-card setup previously failed. Do not retry billing or create a paid Azure resource without the user's explicit approval. The F0 quota is not a promise that every moderation workflow is free or unlimited.

## Production contract remains unchanged

The existing contract requires an HTTPS endpoint and server-side bearer token. It sends a provider media URL and content type, and accepts only `safe`, `review` or `blocked`. Only `safe` permits storage/publication. Timeout, malformed response, review, blocked or unavailable moderation must fail closed and release reserved credits.

A future bridge for a self-hosted moderator must securely fetch only allowlisted provider media, enforce size/time limits, inspect the actual image/video frames, return an auditable provider/reference and never expose its token to the browser. It must not accept arbitrary user-supplied URLs or become an SSRF proxy.

## Current operational status

- `BARKALMO_CINEMA_MODERATION_URL`: not configured.
- `BARKALMO_CINEMA_MODERATION_TOKEN`: not configured.
- `BARKALMO_CINEMA_PRODUCTION_ENABLED`: remains false.
- No moderator service, paid plan, Render deployment or database migration has been created/applied.

**Recommendation:** keep the current fail-closed behavior. Treat OpenModerate as the preferred no-per-call-fee candidate for a measured, non-production proof of concept, not as an approved production safety layer. Revisit Azure F0 only if the user chooses to resolve the billing setup.
