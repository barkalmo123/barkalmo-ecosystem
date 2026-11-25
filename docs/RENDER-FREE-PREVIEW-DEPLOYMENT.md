# Render free preview deployment — Barkalmo ecosystem

## Intended deployment
- Render service type: Static Site (free to deploy; no paid compute plan).
- Service name: `barkalmo-ecosystem-preview`.
- Git repository: `https://github.com/barkalmo123/barkalmo-ecosystem`
- Branch: `main`
- Build command: `npm install --no-audit --no-fund && npm run build`
- Publish directory: `dist`
- Automatic deploys: enabled on commits to `main`.
- No database, worker, paid web instance, persistent disk, or custom domain is provisioned for this preview.
- Expected candidate page after deployment: `/candidate-workspace.html`.
- Expected administrator overview after deployment: `/admin-dashboard.html`.

## Build routing change
The Vite multi-page build now includes `admin-dashboard.html` and `candidate-workspace.html` in addition to the existing page entries, so the two previews are emitted into the published `dist` directory.

## Current deployment blocker
The Render service-creation request was rejected because Render reported that the private GitHub repository URL is invalid or unfetchable. The GitHub repository itself is accessible through the connected GitHub account, but Render's connected Git deployment credentials do not currently appear to grant Render access to this private repository. No Render service was created and no deployment was started.

## Required account action
In Render, open Account Settings → Account Security → Git Deployment Credentials, add/connect the GitHub account that owns `barkalmo123/barkalmo-ecosystem`, and authorize access to this private repository. Then retry creation as a Static Site using the settings above, or open the Render Static Site creation page and select the repository after connecting it.

## Cost and limits
Render documents Static Sites as free to deploy. Static sites still consume the workspace's included outbound bandwidth and build-pipeline minutes. If no payment method is attached, Render documents that exceeding included usage suspends services or pauses new builds instead of charging a payment method. Monitor workspace usage in the Render Dashboard. This is a testing preview, not a production hosting guarantee.

## Runtime truth
The candidate workspace and administrator dashboard are front-end previews. Candidate profile edits are in-memory only; authentication, profile persistence, CV upload, AI extraction, vacancy matching APIs and application submission are not connected by this static-site deployment. The preview must not be used for real candidate records or hiring operations.


## User decision — deployment deferred (2026-11-25)

The user has asked to continue ecosystem development and defer deployment until a later time. Do not create or deploy this Render service unless the user explicitly asks to resume. The prior create-service requests failed before provisioning, so there is no service to terminate. No paid resources or billing method were created by those attempts.
