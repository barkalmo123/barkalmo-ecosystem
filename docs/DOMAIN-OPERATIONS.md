# Barkalmo Domain Operations

## Customer-facing target

Building with Barkalmo should provide:
- A free Barkalmo-hosted subdomain for eligible website projects.
- Custom-domain search and purchase through an approved registrar/reseller partner.
- Connection of domains already owned by customers.
- A dashboard for domain ownership, verification, DNS, TLS, registration term, renewal and expiry state.

The intended customer experience is similar to a domain-hosting provider. This repository does not claim that Barkalmo is an accredited registrar.

## Current code foundation

- `src/domains/hostname.js`: hostname normalization and free-subdomain label validation.
- `src/domains/subdomain-allocator.js`: allocator using a storage adapter with an atomic reservation contract.
- `src/domains/registrar-adapter.js`: provider-neutral registrar lifecycle adapter.
- `src/domains/domain-purchase.js`: custom-domain purchase guard requiring a current quote, explicit confirmation and server-verified payment.
- `contracts/domain-record.schema.json`: domain lifecycle record.

The in-memory hostname store exists only for tests. Production allocation must use durable storage with a unique constraint on the normalized hostname and a transaction-safe reservation operation.

## Free Barkalmo subdomains

Before enabling allocation:
1. Select and verify the Barkalmo-owned base domain and DNS zone.
2. Configure wildcard DNS and hosting routing for the selected namespace.
3. Reserve platform labels such as admin, api, mail, www, support and status.
4. Enforce globally unique normalized hostnames at the database layer.
5. Define account eligibility, site quotas, suspension, abuse response, recovery and release policy.
6. Keep ownership and project association auditable; never recycle a hostname immediately after deletion or suspension.

The example base domain must not be treated as approved until domain control and DNS are verified.

## Custom domains

A production registrar/reseller provider must supply availability, registration, renewal, transfer and status operations. Keep provider credentials on the server and use idempotency keys for operations that may be retried.

The purchase flow must:
- show the exact domain, registration term, current price, renewal price and provider terms;
- obtain explicit customer confirmation;
- verify payment server-side against the quote;
- persist a pending order before contacting the provider;
- use a stable idempotency key;
- reconcile provider responses and asynchronous status changes;
- notify the customer about success, pending verification or failure.

Do not rely on browser redirects as payment proof. Do not silently renew domains without the required customer authorization.

## DNS and TLS

Custom domains must prove control, for example through a DNS TXT challenge, before being attached to a website. The control plane should guide or manage DNS records through approved provider integrations. Issue and renew TLS certificates automatically only after hostname control and routing checks succeed.

Detect dangling DNS records and remove domain mappings when ownership expires or is transferred. Never attach a hostname to a tenant solely because a DNS record points at Barkalmo.

## Current limitations

No registrar/reseller is selected, no Barkalmo domain namespace is approved, no DNS provider is connected, no TLS issuer is configured, no payment provider is connected and no production persistence adapter exists. The code in this repository is a provider-neutral foundation, not a live domain sales or hosting service.
