# Building with Barkalmo — Asset Storage

## Lifecycle

The asset service is provider-neutral and dependency-injected. Its lifecycle is:

1. A verified account requests an upload for a website project.
2. The API checks the allowed MIME type, per-file limit and account storage quota.
3. The PostgreSQL repository atomically reserves quota and records a pending asset under the authenticated account and project.
4. The private S3-compatible storage adapter issues a short-lived, single-object upload URL with a signed content-type and content-length.
5. The browser uploads directly to private object storage.
6. The API verifies object size and content type from storage metadata, then invokes the required malware/content scanner.
7. Only a clean file becomes `ready`. Rejected objects are deleted.
8. The project owner can list or delete their own assets, and request a short-lived preview URL only after the asset is ready.

## Initial file policy

| Type | Maximum size |
| --- | ---: |
| JPEG, PNG, WebP, GIF, AVIF | 8 MiB each |
| WOFF, WOFF2 fonts | 2 MiB each |
| PDF | 10 MiB each |

SVG, HTML, JavaScript, archives and executable files are not accepted as uploaded assets in this first version. This avoids treating active content as a passive media upload. A future code deployment pipeline must handle source files separately and build them in an isolated worker.

The default account quota in the service is 100 MiB. Production plans must inject their entitlement-derived quota. The repository must atomically check current usage, reserve bytes and create the pending asset in one transaction so concurrent uploads cannot exceed the allowance. The default is a development baseline, not a published commercial plan.

## Adapter requirements

The repository must implement:
- `reserveUploadAndCreatePendingAsset({ asset, quotaBytes })` — one atomic database transaction that checks current usage, reserves the bytes and creates the pending asset; it returns `{ accepted: true }` or `{ accepted: false }`.
- `getAssetById({ assetId, ownerAccountId })`
- `markAssetScanResult(...)`
- `listAssetsByOwner({ ownerAccountId, projectId, limit })`
- `deleteAssetById({ assetId, ownerAccountId })` — also releases any reserved quota for the pending or stored asset.

The upload quota reservation is committed before a signed URL is issued. If URL creation fails, the service removes the pending record and releases its reservation. The database implementation must make this cleanup idempotent.

The S3-compatible adapter is implemented with injected SDK command constructors and signer, so the repository does not force a specific cloud vendor. It uses a private bucket, generates short-lived upload URLs for one server-generated object key, signs content-type and content-length, and generates short-lived signed GET URLs for inline previews. Configure bucket policy to deny public access and require TLS. Never accept a browser-supplied object key or owner ID. Production must also ensure quota reservation is atomic to prevent concurrent uploads exceeding a user's allowance.

The scanner is mandatory. Do not mark an asset ready when scanning is unavailable, inconclusive or failed. Preview URLs are short-lived and issued only after checking ownership and `status = ready`; they are private signed URLs, not public bucket access.

## Security and operations

- Object keys are generated server-side and include an account/project namespace.
- Do not trust the filename, declared MIME type, browser checksum or content-length alone.
- Validate actual object metadata after upload.
- Add rate limits, upload-intent expiry cleanup, orphan-object cleanup and audit events.
- Never make the bucket public to simplify previews.
- Use an isolated publishing worker to copy only approved assets into a published site's release bundle.
- Apply plan entitlements server-side; never trust a plan name or quota sent by the browser.

## Current status

The Website Builder API runtime composes the PostgreSQL asset repository, private S3-compatible storage adapter and Bouncer scanner from server-side environment variables. The same runtime is injected into the central Careers CV service. The upload lifecycle is implemented with owner/project scoping, quota reservation, private signed URLs, metadata verification, mandatory clean scan and ready-only preview.

The Bouncer scanner also supports scanning buffered uploads before storage. It is reused by the standalone Careers, Academy, HR, Community Hub, LMS School and Ride/Food Ordering upload paths. See [Shared Private-File Security](./SHARED-UPLOAD-SECURITY.md) for module coverage, environment requirements and file-size limits.

Do not treat configuration as verified merely because code can read environment variable names. Each separately deployed service must have the scanner token configured server-side, and its storage bucket and credentials must be reachable. GitHub tests cover the scanner buffer contract and selected quarantine behavior; live storage/scanner verification still requires deployment environment access and a real non-production upload test.
