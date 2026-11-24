# Ecosystem portal foundation

The repository now contains the first browser application for the Barkalmo ecosystem.

## Stack

- Vite 6 for local development and static production builds.
- Browser-native JavaScript modules for the first portal interface.
- CSS with responsive layouts and reduced-motion support.
- The checked-in service registry at `config/services.example.json` is the portal's current data source.

This deliberately keeps the first portal lightweight. It does not introduce a new database, identity provider, payment processor, or service backend. Product repositories remain independent.

## Run locally

Requirements: Node.js 20 or later and npm.

```sh
npm install
npm run dev
```

Create a production bundle:

```sh
npm run build
npm run preview
```

The production output is written to `dist/` and can be hosted by a static-site provider.

## Current behaviour

- Reads the product list from the service registry.
- Displays the Barkalmo product areas as cards.
- Filters the directory by category and search text.
- Links to the existing main Barkalmo website.
- Labels services using their registry status; planned services are not presented as operational.

## Not implemented yet

- User registration, sign-in, SSO, roles, and session management.
- API gateway or server-side service adapters.
- Live product links, because production endpoints have not yet been verified.
- Payments, notifications, user-specific dashboards, and admin tools.
- Automated build/test verification in this repository.

Do not change a service's status to `live` or publish a production endpoint until its owner confirms the endpoint, authentication method, data boundaries, and operational readiness.
