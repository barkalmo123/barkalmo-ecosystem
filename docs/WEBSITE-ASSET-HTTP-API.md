# Website asset HTTP API

The asset service is exposed through a Fetch API handler factory in `src/builder/asset-handlers.js`. The host application must mount this handler behind its API router and inject both the asset service and a server-side bearer-token verifier.

## Routes

All routes require a verified bearer token. The account owner is derived only from the verified identity; request-body ownership fields are ignored.

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/v1/builder/projects/:projectId/assets` | Request a short-lived signed upload URL |
| GET | `/api/v1/builder/projects/:projectId/assets?limit=50` | List the account's project assets |
| POST | `/api/v1/builder/assets/:assetId/complete` | Verify object metadata and run the configured scanner |
| GET | `/api/v1/builder/assets/:assetId/preview` | Issue a short-lived preview URL for a ready, owned asset |
| DELETE | `/api/v1/builder/assets/:assetId` | Delete an owned asset and its stored object |

Upload intent accepts `fileName`, `contentType` and `sizeBytes`. The response includes the signed HTTPS upload URL, expiry timestamp and safe asset metadata. The private object key and account owner identifier are not returned.

The browser uploads the file directly to the signed URL using the exact content type and size approved by the server, then calls the complete route. An asset is usable only after the scanner returns a clean result and the service marks it `ready`. Preview URLs are short-lived, private signed GET URLs issued only to the owning account for ready assets. Pending or rejected assets must not be displayed as publishable media.

## Host integration

Create the service using the PostgreSQL asset repository, private S3-compatible storage adapter and a real malware/content scanner. Pass that service to `createWebsiteAssetHandlers({ service, verifyAccessToken })`. Mount the returned `handle(request)` function at the API boundary. Do not expose service-role credentials or storage secrets to the browser.

The handler is a transport layer only. It does not create a bucket, configure a scanner, mount itself into a running server, or apply the proposed SQL migration. Those deployment tasks remain outstanding and require environment-specific configuration and approval.
