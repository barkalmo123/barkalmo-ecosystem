# Administrator workspace permissions

## Endpoint
`GET /v1/admin/workspace/bootstrap` is registered in the central gateway and requires a verified bearer identity plus `admin:dashboard:read`.

## Trust boundary
- The gateway authenticates the bearer token and authorizes the route.
- The dispatcher passes only `request.identity.subject` to the workspace service.
- `resolveAccess({accountId})` is an injected trusted adapter that must load current grants from the authoritative identity/access-control store. It must not infer grants from browser input, display names, email domains, unsigned token claims, or role labels.
- The service filters grants against the known admin navigation capability catalogue and returns only the corresponding navigation groups.
- The endpoint rejects query parameters, so a browser cannot request a role or supply capabilities.
- Every destination API must independently enforce its own capability and data scope. Hiding a link is not authorization.

## Required host integration
Configure `adminWorkspace` in `createEcosystemGateway({dispatchers})` using `createAdminWorkspaceDispatch({workspaceService})`, where the workspace service is created with a production `resolveAccess` adapter. Add that dispatcher to the same gateway composition as the operational dashboard. The current repository does not contain a live identity database adapter or mounted host server; no user grants are configured by this contract alone.

## Browser
The administrator dashboard requests this endpoint using the host-provided `window.barkalmoAuth.getAccessToken()` provider. It does not use a client-side role selector or persist access tokens. Without the provider or server adapter, it shows a clear unavailable/sign-in state.

## Tests
`test/admin-workspace.test.js` covers capability allowlisting, fail-closed access resolution, query rejection and reliance on the verified gateway subject. Tests are authored but have not been executed in this environment.
