# Barkalmo Central Account — camera-based face recognition sign-in

## Status

**Partially implemented server-side contract; not connected or enabled.** The repository now contains a fail-closed broker interface and unit-test coverage for enrollment, liveness-result enforcement, single-use challenges, sign-in code issuance, and revocation. No camera UI, recognition model, liveness engine, persistence adapter, Supabase identity bridge, or production deployment is connected. No biometric data is being collected.

## Product requirement

Barkalmo Central Account must offer a camera-based facial-recognition sign-in option alongside email and password. The user explicitly wants the camera to scan and recognise their face. A device PIN, fingerprint, passkey prompt, or operating-system Face ID dialog is not a substitute for this requested feature.

The same central identity must work across Barkalmo ecosystem products through the existing central account and product SSO boundary.

## User experience

1. A signed-in user opens Account Security and explicitly chooses **Register face sign-in**.
2. The page explains what biometric data is created, why it is needed, retention/deletion, and that face sign-in is optional. Registration requires explicit consent and recent account authentication.
3. The browser requests camera permission over HTTPS and performs a guided capture with quality checks.
4. A liveness check must establish that a live person is present. A still photograph or ordinary prerecorded video must not be accepted.
5. The service creates a face template using a reviewed recognition model. Do not retain raw capture frames after processing unless a separately approved, time-limited fraud investigation process requires it.
6. On sign-in, the user selects **Sign in with face recognition**, enters the account identifier needed to locate the account, and completes a fresh camera/liveness challenge.
7. The server performs the comparison and issues a short-lived, one-use authentication assertion only after a successful match. The assertion must be bound to the browser challenge, account, origin, and expiry.
8. The assertion is exchanged through an approved central identity-provider flow to create a normal Barkalmo Central Account session. Product SSO continues to use the existing central account session.
9. Users can view and revoke registered face sign-in credentials from Account Security. Revocation must take effect immediately.

## Non-negotiable security requirements

- **No device PIN or fingerprint flow** as the requested face-sign-in experience.
- No client-only face comparison and no trust in a browser-supplied match score.
- No raw face image or face embedding in browser local storage, session storage, logs, analytics, URLs, or error reports.
- Encrypt biometric templates at rest with envelope encryption; keep encryption keys outside the database and rotate them.
- Use a reviewed face-recognition model and independently tested presentation-attack/liveness detection. A face detector or basic embedding comparison alone is not sufficient.
- Rate-limit by account, IP, device/session, and challenge; add lockout/risk controls without creating an account-enumeration oracle.
- Use constant-shape public responses for unknown accounts and failed matches.
- Use a short-lived, single-use challenge and assertion; prevent replay and cross-origin use.
- Require recent authenticated account access to enroll, replace, or remove a face template.
- Provide an immediate revocation path and a recovery process that does not silently weaken account security.
- Require an additional independent verification for payments, withdrawals, credential changes, and Superadmin actions. Face-only sign-in must not automatically authorise these high-impact actions.
- Keep biometric templates in a dedicated restricted schema/service, separate from ordinary profile data and product databases.
- Audit enrolment, successful/failed verification, changes, and revocation without logging biometric material.

## Architecture constraints found in the current repository

- Browser authentication is currently provided by Supabase Auth through `src/auth/supabase-browser.js` using PKCE and session storage.
- The current account portal in `src/auth/account-portal.js` supports password, email confirmation, magic-link, and password recovery flows.
- Protected account APIs are dispatched by `src/auth/account-http.js` and registered in `src/gateway/account-routes.js`.
- Product SSO is handled by `src/auth/product-sso.js`.

A camera match cannot safely be treated as a Supabase session by itself. The production implementation needs a supported central identity-provider bridge (preferably an OIDC-compatible face-authentication broker accepted by the configured Supabase Auth project) or another explicitly approved server-side token-exchange design. Do not mint Supabase JWTs in application code or bypass Supabase's session verification.

## Delivery phases

### Phase 0 — provider and legal/security decision

- Confirm the Supabase Auth project's supported external OIDC configuration and the exact session-exchange contract.
- Select a maintained open-source recognition and liveness stack after evaluating model licence, CPU/RAM requirements, false-accept/false-reject rates, demographic performance, and attack resistance.
- Complete a privacy impact assessment and user-facing biometric consent/retention/deletion terms appropriate to Kenya's Data Protection Act and any other applicable jurisdictions.
- Decide where the inference service and encrypted template store will run, and verify available capacity and hosting cost.
- Define independent account recovery and support procedures. Do not use a face match as the only way to recover an account.

### Phase 1 — isolated prototype

- Build a non-production camera capture and liveness prototype using synthetic/test subjects only.
- Benchmark CPU-only inference and latency on the intended Render environment.
- Verify that frames and templates never enter logs, telemetry, or browser persistence.
- Test photo, screen replay, prerecorded video, mask, lighting, occlusion, and repeated-attempt scenarios.

### Phase 2 — central identity integration

- Add consent, enrollment, encrypted template lifecycle, liveness challenges, matching, rate limits, and revocation.
- Integrate through the supported identity-provider/session exchange; preserve existing Supabase PKCE session semantics and central product SSO.
- Add account-security UI for enrolment and revocation, plus the camera sign-in UI.
- Keep the feature behind a server-side feature flag until all security gates pass.

### Phase 3 — verification and controlled release

- Add unit, API, database/RLS, replay, rate-limit, privacy, and end-to-end browser tests.
- Run independent biometric performance and presentation-attack testing.
- Confirm deletion/revocation and backup-retention behaviour.
- Verify the production provider configuration, encryption secrets, monitoring, incident response, and rollback.
- Enable only after a successful review and deployment verification.

## Acceptance criteria

The feature is not complete until all of the following are true:

- A user can opt in, register their face with the camera, and later sign in using a fresh camera scan.
- A device PIN, fingerprint, or passkey prompt is never presented as the face-recognition feature.
- A photograph or ordinary replay attack is rejected by tested liveness controls.
- The server, not the browser, makes the final match decision.
- Successful recognition results in a valid central Supabase-backed session and works with product SSO.
- Unsuccessful or ambiguous matches fail closed and do not disclose whether an account exists.
- Users can revoke and delete their biometric template and understand the retention policy.
- High-risk operations still require independent step-up verification.
- Automated tests pass and the feature is deployed and verified before it is described as live.

## Cost position

**Hard budget constraint: zero additional user spend.** Do not add a paid face-recognition API, per-scan service, commercial model licence, paid SDK, new hosting plan, paid database tier, or paid monitoring product. Do not enable billing, upgrade a plan, or incur a charge on the user's behalf.

Use only software and exact model artifacts whose licences explicitly permit the intended commercial use at no charge. A free code licence does not automatically make pretrained weights free for commercial use. If a model requires a paid licence or its rights are unclear, reject it and continue screening alternatives; never silently substitute it.

Use existing Barkalmo infrastructure only if its current plan has enough spare CPU, memory, storage, bandwidth, and backup capacity. Before deployment, measure resource use and confirm that the implementation stays within existing included quotas. If it cannot meet security and reliability requirements at zero additional spend, keep the feature disabled and report the constraint rather than charging or shipping an unsafe compromise.

Open-source software can avoid per-scan API charges, but it cannot guarantee unlimited free compute or storage. Security, privacy, independent attack testing, and operational readiness remain mandatory even under this budget constraint.
