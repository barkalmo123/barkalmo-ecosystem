# Careers candidate HTTP API boundary

## Endpoints in this contract
- `GET /api/careers/me/workspace`
- `GET /api/careers/me/profile`
- `PATCH /api/careers/me/profile` — requires `expectedVersion` and a profile `patch`.
- `GET /api/careers/me/matches`
- `GET /api/careers/vacancies` — published vacancies only.
- `POST /api/careers/applications` — vacancy ID and application answers.
- `POST /api/careers/applications/:applicationId/withdraw` — expected profile/application version.
- `POST /api/careers/me/cv/import` — private file ID, metadata and explicit consent.
- `POST /api/careers/me/cv/confirm` — candidate-selected extraction sections and expected profile version.

## Security model
- Every request requires a bearer token verified by the injected identity gateway for audience `barkalmo-api`.
- Actor account ID is derived only from verified identity subject; request body cannot supply or override it.
- Every mutation requires an injected CSRF/origin verifier. Use strict Origin allowlisting and a synchronizer/double-submit token if cookie-auth is introduced. Bearer-only clients should still enforce allowed origins at the edge.
- Never trust client-provided roles or permissions. Domain services must enforce product permissions and candidate ownership.
- Application history must be read through the applicant-scoped repository adapter. Candidate requests never accept applicant ID.
- CV import accepts only a private file reference. The document adapter must verify ownership and malware-scan status before AI extraction.
- Request body limit is 64 KiB for this JSON API. Binary uploads belong on a separately authenticated private upload flow with content-type/size validation and malware scanning.
- Errors return safe envelopes; unexpected internal errors do not disclose exception details.

## Mounting contract
The handler is framework-neutral and returns `{status, body}`. A Node/Express/Fastify adapter must map request method/path/headers/body and write the returned status and JSON body. Apply TLS, rate limits, request logging with redaction, security headers and a trusted proxy policy at the server boundary.

## Not yet production-live
This repository currently contains a Vite frontend build and service contracts. This handler is not mounted in a running API server. It requires production token verification, CSRF/origin verifier, database-backed Careers repositories, secure document storage/scanning, rate limiting, monitoring and deployment. Do not send real candidate records to the prototype until those controls are installed and verified.
