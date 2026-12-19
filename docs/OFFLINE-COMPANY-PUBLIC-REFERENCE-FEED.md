# Offline Company public-reference feed

## Status

The local IndexedDB cache and display path exist, but no approved server-side company-reference publisher/feed has been identified in this repository. The cache is therefore intentionally not populated from Community Hub announcements, HR records, payroll documents, or guessed policy content.

This is a launch blocker for the offline reference library, not a reason to seed sample policies.

## Required source of truth

Before implementing the feed, the product owner must identify the authoritative Barkalmo workspace that owns and publishes:
- approved policy summaries;
- department guides explicitly marked for company-wide offline access; and
- operations notices explicitly marked for company-wide offline access.

The source must support publication state, revision/version, publication timestamp, and an explicit offline-publication classification. Drafts, archived content, private employee documents, payroll/finance/payment information, identity records, credentials, device/security material, and confidential HR content must never be returned.

Community Hub announcements are not automatically an authoritative policy source. They may be used only if the owner explicitly designates a separately permissioned, approved-public subset and the API enforces that boundary.

## Feed contract

Once the source is confirmed, expose an authenticated, read-only endpoint under the Offline Company API. The gateway must require the signed-in central account and the `offline-company:access` capability, and the handler must additionally enforce the source's published-public visibility rules server-side.

Suggested response envelope:

```json
{
  "data": {
    "references": [
      {
        "id": "stable-source-id",
        "category": "policy-summary",
        "title": "Approved title",
        "summary": "Short approved summary",
        "content": "Approved offline-safe text",
        "sourceVersion": "immutable-or-monotonic-revision",
        "publishedAt": "2026-01-01T00:00:00.000Z",
        "published": true,
        "offlinePolicy": "public-reference"
      }
    ],
    "sourceVersion": "feed-revision",
    "generatedAt": "2026-01-01T00:00:00.000Z"
  }
}
```

The values above are illustrative schema examples only; they are not real company policies or reference records.

## Client population and cache rules

- Fetch only after central-account authentication and successful local verification of the device's signed lease.
- Populate via the existing `cachePublishedReferences(accountId, items)` validator; never write raw API responses directly to IndexedDB.
- Keep the existing allowlist: `policy-summary`, `department-guide`, and `operations-notice`.
- Keep the existing limits: 100 items, 1 MiB total serialized cache, and 24-hour expiry.
- Treat the feed as read-only. No offline edits or uploads are allowed.
- On feed refresh, reconcile by stable ID and source version; handle explicit unpublishing/revocation so removed items do not remain available until ordinary expiry.
- Scope all cache reads and writes to the verified central account. Purge on sign-out/account switch.
- Render content as text, not trusted HTML.
- Record server-side publication and access audit events without copying confidential source material into logs.

## Required tests before enabling population

1. Only published records explicitly classified `public-reference` are returned.
2. Draft, archived, private, and sensitive record classes are excluded server-side.
3. Account A cannot fetch or overwrite Account B's cache.
4. Invalid categories, malformed fields, oversize items, and oversize feeds are rejected or safely excluded.
5. Source revisions replace older versions deterministically.
6. Unpublished/revoked items are removed from the local cache on refresh.
7. Expired cache entries are removed and cannot be displayed offline.
8. Sign-out and account switching purge the correct account's reference cache.
9. Network failure leaves the last unexpired approved cache read-only; it never fabricates new references.

## Implementation status

The product direction is now a new Superadmin-managed Company Reference Library. The following foundations are present in this branch:

- Central identity/security database migration: `20261220170000_offline_company_public_reference_library.sql`.
- Superadmin-only draft creation, explicit publication, and withdrawal service.
- Append-only lifecycle events and monotonic source revisions.
- Authenticated employee feed that returns only rows explicitly marked published and `public-reference`.
- Gateway routes and platform adapter wiring using the dedicated `offline-company:references:manage` capability for administration and `offline-company:access` for employee reads.
- Client refresh after local signed-lease verification, account-scoped cache validation, expiry and full-feed replacement so withdrawn items are removed on successful refresh.
- Superadmin page controls for drafting, publishing, withdrawing and reviewing reference records.

No company policy text or sample company records have been fabricated. Superadmin must enter and approve actual company material after the migration is applied through the approved deployment process.

## Remaining validation before release

1. Run the new reference-library service, gateway and cache tests on the latest branch head.
2. Apply and verify the migration in the intended central identity/security database; do not use the HR database.
3. Confirm the `offline-company:references:manage` capability is granted to the intended Superadmin role by the existing trusted access policy.
4. Create and explicitly publish approved company content; verify draft and withdrawn content never appear in the employee feed.
5. Verify a device refresh removes withdrawn references and retains the previous cache on malformed feed responses.
6. Complete account-switch, sign-out, expiry and offline real-device acceptance tests.

The library must remain a read-only public-reference subset. Private HR, payroll, finance, payment, identity, credential and security records must never be added to it.