# Render backend runtime connection

This repository currently deploys the static preview only. The API process is implemented at `src/platform/server.js` and starts with `npm start`, but it is not operational until the private database and Supabase Auth settings below are configured.

## Render web service

Create one **Web Service** from `barkalmo123/barkalmo-ecosystem`, branch `main`:

- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`
- Health check path: `/health/ready`
- Instance: Free, if the account offers the Free instance for this service
- Auto-deploy: enabled after CI checks are green

Do not create a paid instance, managed database, disk, or background worker as part of this step. The central PostgreSQL database remains the existing Supabase project. The static site is a separate Render service.

## Backend environment variables

Set these in the **backend Web Service's Environment** page. Do not commit values or paste secrets into ChatGPT.

| Variable | Required | Value source |
|---|---:|---|
| `BARKALMO_DATABASE_URL` | Yes | Supabase Connect dialog; use the session pooler URI and the restricted `barkalmo_backend` database role |
| `SUPABASE_URL` | Yes | `https://vlmcfymcwzgzwwoedeoo.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase API Keys; publishable key only |
| `BARKALMO_INVITATION_ENCRYPTION_KEY` | Yes for invitations | Generate a fresh 32-byte base64 key using `openssl rand -base64 32` |
| `RESEND_API_KEY` | Yes for email | Resend dashboard API key |
| `RESEND_FROM_EMAIL` | Yes for email | A sender address on a domain verified in Resend, in `Barkalmo <invites@your-domain>` format |
| `BARKALMO_PUBLIC_APP_URL` | Yes for email | Public static site URL; use the final Barkalmo domain after DNS is configured |
| `PORT` | No | Render supplies this automatically; the server defaults to 10000 |
| `BARKALMO_BOOTSTRAP_ADMIN_SUBJECT` | One time only | Exact Supabase Auth user UUID for the initial administrator; remove immediately after successful bootstrap |

Do not use the Supabase service-role or secret key as `SUPABASE_PUBLISHABLE_KEY`. The browser uses the separate build-time variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; these must contain only the public URL and publishable key.

## Database role prerequisite

The restricted `barkalmo_backend` role was created without LOGIN. Before a backend connection can work, an administrator must privately set a unique strong password for that role in the Supabase SQL Editor, then obtain/update the session-pooler connection URI using that role. Never paste the password into this repository or chat.

The backend connection must use TLS. The pool rejects insecure SSL modes. If the Supabase pooler provides a CA certificate requirement, set `BARKALMO_DATABASE_SSL_CA` in Render to the trusted CA contents.

## Frontend environment

On the existing static site service, configure these **build-time** variables and redeploy:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_BARKALMO_API_BASE_URL` = the HTTPS URL of the backend Web Service

No private database, Resend, encryption, producer, or service-role secrets may use a `VITE_` prefix.

## Invitation worker

The delivery worker starts with `npm run start:invitation-worker`. It needs the same database URL, invitation encryption key, Resend API key, sender, and public app URL. Do not run it as a second copy of the API server. Keep invitation delivery disabled until a separately supported worker/cron runtime is available within the user's no-billing constraint. The invitation outbox safely retains queued work while the worker is absent.

## Verification sequence

1. Confirm the backend starts and `GET /health/live` returns `200`.
2. Confirm `GET /health/ready` returns `200` only after PostgreSQL TLS connection succeeds.
3. Confirm the Supabase publishable key can verify an existing Auth user.
4. Bootstrap exactly one initial root administrator with the one-time subject variable, then remove that variable.
5. Confirm the static site has the backend URL and public Supabase settings.
6. Test sign-in, account security, admin account listing, invitation queueing, and suspension/session revocation.
7. Only enable Resend delivery after the sending domain is verified and the worker runtime is ready.

## Current boundary

A successful static-site deployment does not mean the backend, account API, Resend delivery, or product databases are live. Product databases remain independent and are connected only through approved product adapters.