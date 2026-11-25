# Automated verification baseline — 25 November 2026

The full repository test command (`npm test`) was run in GitHub Actions on commit `5f6265deb451d7869079187034ad4c7f77915816`: 456 tests were discovered, 416 passed and 40 failed. The failures span older identity, finance, HR, event bus, gateway, merchant ordering, website builder/asset and workforce tests; the Node 22 run also exposes a JSON-module import without an import attribute. These are not reported as passing, and they have not all been triaged or fixed in this phase.

To validate the new database/runtime work independently, CI now runs `npm run test:platform`, covering audit service privacy/authorization, HMAC producer verification, PostgreSQL pool configuration, adapter contract validation and central gateway route behavior, followed by the Vite production build. A focused CI run on commit `8bb3f427935dd22ace94cd0518e091f8f6216510` completed successfully. A further run is triggered for the latest machine-ingest route test.

The focused suite is not a substitute for the full suite. Full-repository stabilization remains a release gate before production deployment. No Render deployment has been started.
