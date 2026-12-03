# Community Hub hosting and routing — authoritative correction

Snapshot: 3 December 2026.

## Required operating model

Community Hub is an existing, independently deployed Render web service. Keep that exact service and its existing product-owned Supabase database. Do not create a second Community Hub service, duplicate its database, import or copy its records, or apply a new infrastructure Blueprint that provisions a replacement.

The current service observed in Render is:

- Service: `barkalmo_community`
- Service ID: `srv-dbdsrrjncjis73dd1o2g`
- Existing Render URL: `https://barkalmo-community.onrender.com`
- Render plan: Free
- Repository: `barkalmo/barkalmo_community`
- Branch: `main`
- Latest observed deployment: Live
- Existing database: the current Community schema in the existing Supabase project; retain it unchanged.

## Ecosystem routing

Customers should enter Community Hub through the unified portal directory:

`https://barkalmo.co.ke/digital/community/`

The existing service remains the upstream application behind that directory. Its own Render URL remains available as the service's hosting address, but should not be promoted as a separate customer-facing product destination. Keep login callbacks, API requests and account navigation on the forwarded `/digital/` base path where supported.

## Custom domain

The old Community-specific custom domain must be detached from the existing Render service. This change must not delete or rename the service, alter the generated Render URL, change its Free plan, modify environment variables unrelated to host routing, or touch database configuration.

The Render integration available during this pass exposes service and deployment inspection but no custom-domain list/removal operation. Therefore the old custom-domain binding has **not** been verified or removed by this automation. Complete that single operation in the Render Dashboard on the existing service's Custom Domains page, then verify that `barkalmo-community.onrender.com` remains live and the ecosystem directory still proxies correctly.

## SSO and acceptance

Central account SSO is not considered complete merely because the frontend redirect code is present. The required authorization-code migration, exact registered callback and matching client secrets must be verified before claiming SSO acceptance. Do not paste secrets into chat.

The existing service must pass account linking, login, logout, group access, messaging, moderation, notification and media acceptance tests before it is labelled fully production-ready.

## Explicit prohibition

Do not apply the previously drafted Community Blueprint. It proposed provisioning a new service and conflicts with the user's instruction to retain the existing service. It is not required for the directory integration.
