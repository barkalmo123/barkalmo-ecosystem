# Central Account face authentication — implementation status

This work is intentionally fail-closed. The Account Security page now includes a camera permission/preview check, but that check is not face recognition and does not transmit or retain images.

| Area | Current implementation | Release gate |
|---|---|---|
| 1. Camera UI | HTTPS-only front-camera preview; no image capture/upload; tracks stopped on exit | Guided enrollment capture only after server endpoints and privacy notice are approved |
| 2. Detection/alignment | Research-only detector response contract and five-landmark geometric alignment helper | A reviewed, rights-cleared detector must actually run and produce validated landmarks |
| 3. Recognition | Randomly initialized research embedding network only | Consented dataset, trained model, held-out accuracy/false-accept/false-reject results and commercial rights |
| 4. Liveness | Randomly initialized PAD scaffold only | Trained PAD, camera-injection threat controls and independent PAD testing |
| 5. Encrypted credentials/session | Broker interface only; no production repository or OIDC issuer | Key-managed encrypted template storage, atomic challenge repository, configured OIDC issuer and Supabase provider verification |
| 6. Account Security lifecycle | Existing security page plus explicit not-enabled state | Enrollment consent, recent-auth enforcement, revoke, deletion, recovery and audit endpoints |
| 7. Verification/activation | Unit and CI contracts only | End-to-end device matrix, penetration/security review, operational capacity review and controlled rollout |

## Non-negotiable behavior

- Existing email/password, email-link and account recovery remain the available sign-in methods.
- No biometric template, raw frame, face embedding or camera recording is stored by this camera preview.
- No browser-side face score may authorize a login.
- No model with unresolved commercial/training-data rights may be used.
- No production biometric collection, database migration, provider configuration, deployment, merge or feature activation is authorized by this change.
- A face sign-in option must not be displayed as active until all seven release gates are independently satisfied.
