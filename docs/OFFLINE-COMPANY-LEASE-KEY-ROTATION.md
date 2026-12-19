# Offline Company lease-signing key rotation

Offline authorization leases use Ed25519 signatures. The API publishes public verification keys at `GET /api/offline-company/lease-keys`; the private signing key must never be published or committed.

## Configuration

The active signer remains configured with:

- `BARKALMO_OFFLINE_COMPANY_LEASE_SIGNING_PRIVATE_KEY`
- `BARKALMO_OFFLINE_COMPANY_LEASE_SIGNING_KEY_ID`

To rotate without invalidating still-valid offline leases, configure the prior public keys in `BARKALMO_OFFLINE_COMPANY_LEASE_PREVIOUS_PUBLIC_KEYS_JSON`. The value is a JSON array, for example:

```json
[
  {
    "keyId": "lease-key-previous",
    "publicKeyPem": "-----BEGIN PUBLIC KEY-----\\n...public PEM...\\n-----END PUBLIC KEY-----"
  }
]
```

Only public PEM material belongs in this array. Never put a private key in it. The API validates Ed25519 type, unique key IDs, HTTPS issuer and a maximum of ten retained keys. The active public key is automatically derived from the configured active private key and appears first in the published key set.

## Safe rotation sequence

1. Generate a new Ed25519 key pair in the approved secrets manager. Assign a new, never-reused key ID.
2. Keep the old active key's **public** PEM in `BARKALMO_OFFLINE_COMPANY_LEASE_PREVIOUS_PUBLIC_KEYS_JSON`.
3. Replace the active private key and active key ID with the new pair and ID in the deployment secrets manager.
4. Deploy and verify that `GET /api/offline-company/lease-keys` returns both the new active key and the retained previous public key. Never expose private key material.
5. New leases are signed with the new active key. Existing leases remain verifiable by clients that refresh the key set.
6. Retain the old public key until every lease signed by it has expired, including the maximum configured lease lifetime and an operational clock-skew/redeployment margin. Only then remove it.

If an old private key is suspected compromised, do not retain its public key merely for convenience: remove trust in that key, accept that leases signed by it will fail validation, and require affected devices to reconnect and obtain a new lease after review.

## Operational safeguards

- Do not reuse a key ID for different key material.
- Keep private keys in the deployment secrets manager; do not place them in source control, browser storage, installer artifacts or the public key endpoint.
- Do not increase offline lease duration as part of routine key rotation.
- Key rotation does not grant workspace permissions or change any account role. Central workspace authorization remains authoritative.
- The key set is capped at ten entries to prevent unbounded trust growth.
