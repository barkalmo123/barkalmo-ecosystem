# Ecosystem application test plan

## Automated tests

Run the project tests with:

```sh
npm test
```

The Node test suite covers service-registry validation, catalogue visibility versus opt-in activation, and the browser API client's same-origin and credential defaults, request correlation IDs, empty responses, structured HTTP errors, network failures and timeout configuration.

## Build verification

Run:

```sh
npm install
npm test
npm run build
```

The GitHub source edits have been committed, but these commands have not yet been executed in a project runtime. A successful Git push is not a substitute for a passing test or build.

## Integration verification still required

- API gateway staging endpoint and TLS.
- Authentication token issuer, audience and expiry validation.
- Product-by-product authorization and data isolation.
- Contract tests against each independently deployed product.
- Accessibility and responsive browser checks.
