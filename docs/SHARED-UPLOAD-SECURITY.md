# Barkalmo shared private-file security

## Shared scanning contract

The Ecosystem API creates one Bouncer scanner from the Website Builder scanner configuration and injects it into the modules that accept user-provided files. The scanner supports both:
- scanning an object through a short-lived private storage URL; and
- scanning the exact in-memory upload bytes before those bytes are written to storage.

A file must receive the explicit `clean` verdict. Missing scanner configuration, timeouts, failed scans, inconclusive verdicts, size mismatches and suspicious/malicious verdicts all fail closed. A failed file is not made available; modules that upload first remove or quarantine the object on failure.

## Module coverage in this change

| Module | Storage path | Security gate |
| --- | --- | --- |
| Website Builder | Private S3-compatible bucket configured on the Ecosystem API | Upload intent, metadata verification, Bouncer scan, ready-only previews |
| Central Careers CV workspace | Same private S3-compatible storage runtime | Consent, owner-scoped upload, metadata verification, Bouncer scan before extraction |
| Careers standalone application | Existing private Supabase Storage bucket | Bouncer scans the uploaded buffer before the file is written |
| HR onboarding documents | Dedicated private Supabase Storage bucket | Signature validation and Bouncer scan before document acceptance |
| Academy lesson materials and payment receipts | Private `academy-private` Supabase Storage bucket | Signature validation and Bouncer scan before status becomes available |
| Community Hub group files | Existing Ecosystem API private S3-compatible bucket under the `community-files/` prefix | Central Barkalmo session, group-membership check, Bouncer scan of exact upload bytes before storage, short-lived protected downloads; 8 MiB maximum |
| Community Hub homepage media | Existing private Supabase homepage media bucket | Bouncer scan before upload; public presentation only after a clean verdict |
| LMS School avatars, branding and assignment files | Existing Supabase Storage buckets | Bouncer scan before upload |
| Ride/Food Ordering item photos | Existing local upload directory | Bouncer scan before the photo is attached to a product |

No public bucket is required for private candidate, HR or Academy documents. Public media is published only after a clean scan and only where the product's existing design intentionally serves public assets.

## Runtime configuration

The main Ecosystem API uses these existing Render environment variables:
- `BARKALMO_WEBSITE_ASSET_S3_ENDPOINT`
- `BARKALMO_WEBSITE_ASSET_S3_REGION`
- `BARKALMO_WEBSITE_ASSET_S3_BUCKET`
- `BARKALMO_WEBSITE_ASSET_S3_ACCESS_KEY_ID`
- `BARKALMO_WEBSITE_ASSET_S3_SECRET_ACCESS_KEY`
- `BARKALMO_WEBSITE_ASSET_BUCKET_PRIVATE=true`
- `BARKALMO_WEBSITE_ASSET_SCANNER_URL=https://api.usebouncer.dev`
- `BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN`

Separately deployed product services that continue to execute their own upload routes (Careers, Community Hub homepage media, LMS School and Ordering) must also receive the scanner URL and token in their own service environment or a shared Render environment group. Community group-file uploads are now handled by the central Ecosystem API and use its shared scanner/storage runtime. The token is never committed to GitHub and must not be copied into client-side environment variables. The central API's S3 credentials remain server-only.

## File-size policy

The Bouncer integration in this repository accepts files up to 8 MiB per scan. Careers CVs, HR documents and Academy assets are limited to that maximum; Community group files are capped at 8 MiB, while Community homepage media and LMS/Ordering images have lower limits. If the scanner provider's account supports a different verified limit, update the server-side policy and tests together.

## Verification boundary

Unit tests verify the scanner's buffered-upload path and Academy's clean-verdict/quarantine behavior. GitHub Actions must additionally run syntax checks for separately deployed CommonJS services and the focused platform test suite. This change does not prove that each Render service has the scanner token configured or that the Supabase buckets/S3 credentials are reachable; those runtime checks must pass before customer uploads are declared live.

## Community group-file centralization

The Community frontend sends group-file uploads, listings, downloads and deletion through the central Ecosystem API using the verified Barkalmo session. Group membership is rechecked by the backend; the client never receives S3 credentials. Upload bytes are scanned before the `community-files/` object is written. File metadata, the Community file message and the upload audit event are committed together in the existing Community PostgreSQL tables. Download links are short-lived, private and attachment-only by default; inline preview is limited to image, video and audio MIME types.

This path reuses the existing private bucket and Bouncer credentials. It does not create a bucket, Render service, database table or migration. If central storage/scanner configuration is unavailable, uploads fail closed rather than falling back to the legacy Community BYTEA/R2 path.
