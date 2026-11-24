# Cloud website asset client

The browser-side `createWebsiteAssetClient` wraps the authenticated ecosystem API and private object-storage upload flow.

## Operations

- `list(projectId)` lists assets belonging to the selected website project.
- `upload(projectId, file, { onProgress })` requests a short-lived upload intent, PUTs the file directly to its signed HTTPS storage URL, then calls the authenticated completion endpoint so the server can verify and scan it.
- `preview(assetId)` requests a short-lived signed preview URL. The server only issues it for ready assets owned by the current account.
- `remove(assetId)` requests owner-scoped deletion.

The default upload transport uses `XMLHttpRequest` so the browser can report real upload progress. The signed storage request does not send ecosystem API bearer credentials or cookies; only the API calls use the configured authenticated API client.

## Integration boundary

Create the normal ecosystem API client with the configured API base URL and a trusted access-token provider, then pass it to `createWebsiteAssetClient({ api })`. The access-token provider must come from the eventual Barkalmo login/SSO integration. Never put a service-role key, storage secret, or database credential in browser code.

This client is an integration module, not proof of a live backend. The API handlers still need to be mounted in the production backend, with a real token verifier, database adapter, private bucket and malware scanner configured. The current builder UI continues to use its local-session media library until those services and the authenticated account experience are connected.
