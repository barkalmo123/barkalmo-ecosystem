# Supabase and Render deployment

## Selected database project

The deployment target selected by the project owner is the existing Supabase project named **Barkalmo**, inside the **Barkalmo** organization.

This repository does not create a new Supabase project and does not provision a Render-managed database. The application connects to the selected project's PostgreSQL database through the `DATABASE_URL` environment variable.

> Before deployment, verify in the Supabase Dashboard that the selected project is the project named Barkalmo under the Barkalmo organization. Use its Session Pooler connection string when the Render service is connecting over IPv4 or when the direct database endpoint is not reachable from the service.

## Render configuration

- Service type: Web Service
- Runtime: Node
- Plan: Free
- Build command: `npm install`
- Start command: `npm run db:init && npm start`
- Health check: `/api/health`
- Database: existing Supabase PostgreSQL project **Barkalmo**
- Render Postgres: not used
- Paid Render resources: not required

## Required Render environment variables

Set these in the Render service's Environment page:

| Key | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Supabase PostgreSQL connection string for the Barkalmo project (secret) |
| `JWT_SECRET` | Generate a long random secret; Render may generate this automatically |
| `OTP_PROVIDER` | `console` until a real email/SMS provider is configured |

Do not commit database passwords, API keys, or other secrets to GitHub. Do not paste them into public issues or source files.

## Database compatibility checks

The app currently uses its own PostgreSQL schema and migrations. It does not yet use Supabase Auth, Storage, Realtime, or Edge Functions. Before production use, confirm that the existing Barkalmo project is suitable for the app's schema and that it does not contain conflicting application tables. Back up the project before running migrations.

The app's startup command runs the schema and migrations. Review the SQL and confirm it is safe for the chosen project before the first production boot.

## First administrator

After the database is connected and the service is healthy, follow the administrator bootstrap instructions in [OPERATIONS.md](./OPERATIONS.md). Do not store bootstrap credentials in the repository. Remove temporary bootstrap environment variables after creating the first system administrator.

## Deployment status

This file records the selected target project and deployment configuration. It does not mean the Supabase connection or Render deployment has completed. Deployment remains pending until the project connection string is added securely to Render and the service passes its health check.
