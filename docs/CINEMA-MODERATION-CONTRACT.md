# Cinema Studio output moderation contract

Generation is fail-closed until an output moderation service is configured.

The configured HTTPS endpoint receives a bounded JSON request over HTTPS. The API refuses redirects to prevent bearer-token forwarding to another host. Only HTTPS `fal.media` provider URLs (including subdomains) and the media types `video/mp4`, `video/webm`, `image/png`, `image/jpeg`, `image/webp`, `audio/mpeg` and `audio/mp4` are accepted. URLs containing credentials, fragments or non-standard ports are rejected. The decision response is limited to 16 KiB by default; malformed, oversized, redirected, timed-out or unavailable responses fail closed. The endpoint receives:
```json
{"media_url":"https://...fal.media/...","content_type":"video/mp4"}
```
with a server-side bearer token. It must fetch and inspect the supplied media, then return JSON:
```json
{"verdict":"safe","provider":"moderator-name","reference":"audit-reference"}
```
Allowed verdicts are `safe`, `review`, and `blocked`. Provider and audit-reference strings are bounded before persistence. Only `safe` is eligible for storage and delivery. A timeout, malformed response, review decision or blocked decision prevents publication and releases reserved credits. The moderator must inspect the actual media, not only the prompt. Keep moderation credentials in Render's server environment, never in the browser or database.

Required environment:
- `BARKALMO_CINEMA_MODERATION_URL` — HTTPS moderation endpoint.
- `BARKALMO_CINEMA_MODERATION_TOKEN` — server-side bearer token.

The endpoint must support video and image media, return within 90 seconds, retain a moderation audit reference, and meet the applicable privacy and data-retention requirements. Validate the endpoint, data-processing agreement, media retention and security posture before production.
