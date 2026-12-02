# Portfolio Builder

Status: **cloud save and publication workflow connected to Website Builder project storage; deployment and public-host verification pending.** Portfolio Builder remains distinct from the general Website Builder.

## Supported profile formats

- Professional portfolio
- Biography / personal profile
- Executive profile
- Academic and research profile
- Creative portfolio
- Business portfolio

## Current editor

- Personal brand, professional title, biography, location and contact details.
- Skills and selected projects.
- Three visual themes, accent colour and SEO title / description.
- Desktop and mobile preview.
- Browser-local draft recovery and standalone HTML export.
- Authenticated cloud save to account-owned Website Builder project storage.
- Project versioning through the existing project API.
- Publication slug reservation and a public viewer at published-site.html?slug=...
- Public rendering occurs in a sandboxed iframe with a restrictive content security policy.

## Access-control hardening

- Portfolio publication rechecks the current active `builder.website-plan` pricing on every publish attempt. If pricing is unset, inactive, fixed-price or quote/usage/rule based, publication fails closed; the current checkout/authorization path is not falsely treated as paid.
- The editor keeps preview available but disables HTML export by default. A user-visible download cannot be unlocked by changing browser state alone; a server-verified entitlement or administrator grant endpoint must be implemented before export is enabled.

## Remaining production gates

- Apply / verify the Website Builder project and publication migrations in the connected database.
- Configure the relevant free / paid plan and storage entitlements, then connect a trusted entitlement check for export and publish.
- Verify the public API route and published viewer on the deployed Render services.
- Complete public slug moderation, abuse reporting and unpublish controls in the user interface.
- Configure custom domains, DNS and SSL after the planned Cloudflare stage.
- Add profile photo / project media cloud upload, malware scanning and private file access.
- Add verified contact-form delivery, analytics, sitemap and structured data.
- Add AI-assisted writing through the authenticated Barkalmo AI connector with usage controls.
- Run end-to-end account isolation, save conflict, publish, unpublish and public access tests.

## Privacy and security

Only the published project snapshot is exposed by the public endpoint. Private account records and unpublished drafts are not returned. Published content is rendered in an iframe with sandbox allow-scripts and a restrictive CSP; forms and network connections are disabled in the public viewer until a separately secured form service is implemented.
