# Account invitation security

The account-administration domain service generates a 256-bit random invitation token for every invitation. It stores only the SHA-256 digest in the invitation record. The raw token is not returned by the admin API and must never be written to application logs, audit metadata, analytics or ordinary database columns.

The delivery outbox receives an AES-256-GCM envelope, not the raw token. The envelope is authenticated against the account ID, invitation ID and expiry timestamp. Changing any of those values makes decryption fail. The delivery worker is the only component that should decrypt the envelope, construct the acceptance link and send the invitation.

## Encryption key

Generate a unique 32-byte key in a trusted environment:

```sh
openssl rand -base64 32
```

Set the result as `BARKALMO_INVITATION_ENCRYPTION_KEY` in the secret manager for the future identity service/worker. Never commit the key, place it in frontend configuration, or paste it into a chat. The application validates that the value is strict base64 encoding of exactly 32 bytes.

Keep the key separate from database backups. Restrict decryption permission to the invitation delivery worker. Key rotation requires versioned envelopes and a controlled re-encryption/expiry plan; do not replace the active key without accounting for queued invitations.

## Current implementation boundary

Implemented in this repository:
- cryptographically random invitation tokens;
- SHA-256 token digests in invitation records;
- AES-256-GCM delivery-envelope sealing/opening with context binding;
- tests for successful decryption, tampering and context substitution;
- platform CI now runs the account invitation service and sealer tests.

Not yet operational:
- PostgreSQL identity repository and migration for accounts, invitations and encrypted outbox records;
- invitation acceptance endpoint with one-time atomic consumption and verified-email binding to Supabase Auth;
- delivery worker and email provider;
- production secret provisioning and live end-to-end verification.

Do not enable account invitations in production until those integration items are complete. The Render preview is a frontend/static preview and does not currently run this identity service.
