# Unified-domain module gateway

The platform API can mount independently deployed product services below the public `/digital/<module>` route space. The catalogue's `path` field is the application entry point; its `publicPath` remains `/services/<module>/` for existing SEO/service-information pages on the same domain. The same Node service serves the built portal frontend from `dist/` and is the upstream origin for the digital directory. The public root domain must remain on the existing Pory site. The browser-facing URL remains on `barkalmo.co.ke`; Render service URLs are upstream-only implementation details and must not be rendered as public navigation links.

## Supported route prefixes

| Public path | Render environment variable | Product |
|---|---|---|
| `/digital/community/` | `BARKALMO_MODULE_COMMUNITY_UPSTREAM` | Community Hub |
| `/digital/lms-school/` | `BARKALMO_MODULE_LMS_SCHOOL_UPSTREAM` | LMS School |
| `/digital/careers/` | `BARKALMO_MODULE_CAREERS_UPSTREAM` | Careers |
| `/digital/code-studio/` | `BARKALMO_MODULE_CODE_STUDIO_WEB_UPSTREAM` and `BARKALMO_MODULE_CODE_STUDIO_API_UPSTREAM` for `/api` and `/ws` | Code Studio |
| `/digital/ordering/` and `/digital/rides/` | `BARKALMO_MODULE_ORDERING_UPSTREAM` | Ordering and ride booking |
| `/digital/barkalmo-db/` and `/digital/database/` | `BARKALMO_MODULE_DATABASE_UPSTREAM` | Independent Barkalmo DB |
| `/digital/family/` | `BARKALMO_MODULE_FAMILY_UPSTREAM` | Barkalmo Family System |
| `/digital/investor-platform/` | `BARKALMO_MODULE_INVESTOR_PLATFORM_UPSTREAM` | Investor Platform / Money Market |
| `/digital/ai/` | Served by the ecosystem frontend | Barkalmo AI workspace (the AI Engine remains an internal backend) |

Set each value to the corresponding service's HTTPS origin in the ecosystem API service environment. There is no public AI Engine upstream variable because the AI Engine is called internally by the ecosystem AI workspace. For any existing product custom hostname, optionally set the matching `BARKALMO_MODULE_<PRODUCT>_LEGACY_HOSTS` variable to a comma-separated list of its hostnames so absolute redirects from that hostname are rewritten back into the module path. Leave an upstream variable unset until that product's service has been confirmed healthy and compatible. The proxy fails closed with a structured 503 response when an upstream is not configured; it does not silently redirect the visitor to another hostname.

## Cloudflare deployment

The repository workflow `.github/workflows/deploy-cloudflare-digital-gateway.yml` can deploy the Worker after credentials are configured.

1. In Cloudflare, create the Worker once as `barkalmo-digital-path-gateway` (or grant the initial deployment token Workers product Admin only for that first creation).
2. Create a least-privilege API token for subsequent deployments with Editor access to this Worker and Workers Routes Write for the `barkalmo.co.ke` zone.
3. Add GitHub repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Never paste the token into source files or chat.
4. Confirm the apex and `www` DNS records are proxied through Cloudflare, and leave the existing `/community*` redirect in place for this first `/digital*` deployment; replace it with a same-domain `/digital/community/` redirect before removing the legacy Community hostname.
5. Run the GitHub Actions workflow **Deploy Barkalmo digital path gateway**.

Cloudflare's current permission guidance distinguishes creating a new Worker (Workers product Admin) from deploying an existing Worker (Editor); route changes also require Workers Routes Write on the affected zone. See the [Cloudflare Workers roles and permissions guide](https://developers.cloudflare.com/workers/authorization/workers/).

## Path-only edge routing (preserves Pory)

- Cloudflare Worker source: `infra/cloudflare/digital-path-proxy.js`.
- Wrangler route configuration: `infra/cloudflare/wrangler.toml`.
- Initial Worker routes only `barkalmo.co.ke/digital*` and `www.barkalmo.co.ke/digital*`.
- The Worker sends `/digital/*` to `https://barkalmo-ecosystem-api.onrender.com`, preserving path, query, request method, origin headers and WebSocket upgrades. The legacy `/community*` alias handler is present in the script but is not routed in the initial Wrangler config to avoid colliding with the existing Cloudflare redirect rule.
- Every other URL is passed to the current origin, so the Pory root site and its other pages stay online.
- The Worker source and route config are committed but have not been deployed to Cloudflare. Cloudflare route deployment and replacing the old off-domain Community redirect are the remaining edge tasks. Keep `BARKALMO_DIGITAL_EDGE_ENABLED=false` until the Worker is live and the module paths are smoke-tested. Then set `BARKALMO_PUBLIC_APP_URL=https://barkalmo.co.ke` and `BARKALMO_DIGITAL_EDGE_ENABLED=true` in the ecosystem API service; this switches new invitation and Careers email links to the same-domain paths without breaking existing links before cutover.

## Upstream application contract

Native portal pages such as Hybrid Cyber, Academy, AI, Website Builder, E-commerce Builder, Portfolio Builder, Creative Studio, Business E-shops, Merchant Portal and the internal HR/admin workspaces are served from the ecosystem build using `/digital` aliases. The AI Engine itself remains a private backend and is not exposed as a public module route. The gateway rewrites root-relative paths in HTML, CSS, JavaScript and web manifests, injects a module-scoped `<base>` element when needed, and forwards `X-Forwarded-Prefix`, `X-Forwarded-Host` and `X-Forwarded-Proto`. Each product must still use the forwarded prefix when generating server-side absolute URLs, OAuth/payment callback URLs and dynamic redirects. WebSocket upgrades are forwarded on the same prefix. Same-origin and configured legacy-host redirects are rewritten by the gateway; cookie paths are scoped beneath the module directory and legacy cookie Domain attributes are removed. Text responses larger than 5 MB are rejected rather than passed through with broken paths.

Do not mark a module migrated merely because its HTML responds. Acceptance requires:
- page and nested-route refreshes work below the prefix;
- CSS, JavaScript, images, fonts and downloads load without leaving `barkalmo.co.ke`;
- API calls, uploads, authentication and callback URLs remain on the same origin;
- cookie paths and logout work correctly;
- WebSockets/realtime work for Community Hub and Code Studio;
- role and tenant isolation remain enforced by the upstream product;
- no redirects to a legacy product hostname occur, except intentional third-party identity/payment providers.

## Origin allowlists prepared

- Community Hub's explicit origin set now includes `https://barkalmo.co.ke` and `https://www.barkalmo.co.ke`; the merged Render deployment is live.
- LMS School's `SCHOOL_ALLOWED_ORIGINS` has been set to those two origins in Render; its environment-change deployment must be confirmed live before module acceptance.

## Rollout safety

This gateway is a migration bridge, not permission to remove the product deployments. Keep existing Render services, databases, storage and custom domains available until the relevant route passes acceptance tests and data/authentication parity is verified. Do not point the apex domain or the whole website at the ecosystem API service: that would replace the existing Pory homepage. Instead, deploy `infra/cloudflare/digital-path-proxy.js` as a Cloudflare Worker with the routes in `infra/cloudflare/wrangler.toml`. It forwards only `/digital*` to the ecosystem API origin and leaves every other path (including `/`, `/pricing` and existing Pory pages) at Pory. The existing legacy `/community*` redirect is left untouched in the first deployment. After the old off-domain redirect is disabled, add a same-domain redirect to `/digital/community/` or add the Worker alias route. Disable or replace the previous Cloudflare redirect that sent `/community*` to `community.barkalmo.co.ke`, otherwise it can take precedence and send users off-domain. Cloudflare deployment and route attachment are still pending; no apex DNS cutover is required.

No upstream environment variables are added automatically by this code change. Configure them only after the upstream has been checked and its base-path support is confirmed. At the current Render inventory check, Barkalmo DB has a staging API service and a preview static site, but no confirmed production API service; do not point `BARKALMO_MODULE_DATABASE_UPSTREAM` at staging. Keep that route unconfigured until the production DB service is identified and approved.
