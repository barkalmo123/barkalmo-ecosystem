# Employee payment destination safeguards

The employee destination workflow separates enrollment from payment authorization.

- Employees request an M-Pesa or bank destination using a non-sensitive display label. The request API does not accept account numbers, phone numbers, PINs, credentials, or beneficiary tokens.
- A trusted vault/provider integration must verify the beneficiary and supply an opaque token through the internal `verifyFromVault` interface. This is not an employee or HR dashboard operation.
- Employee-facing results contain only provider, status, safe masked label, timestamps and version. The opaque beneficiary token is never returned by the service's public methods.
- Payroll disbursement may use only a verified opaque token.
- Destination verification does not approve payroll, authorize a disbursement, or mark any payment paid.
- The provider/vault adapter, callback authentication, and live end-to-end verification remain deployment prerequisites. Until configured, destination verification and payroll payout fail closed.

## HR review and encryption

- The employee dashboard accepts only a provider choice, a masked label, and a reason.
- The HR payroll workspace exposes a verification queue to accounts with `hr:payment-destinations:verify`. HR may approve identity review for vault verification or reject the request; HR cannot enter or set a beneficiary token.
- A trusted vault integration must call the internal verification service only after the request reaches `awaiting_vault_verification`, and the service requires a provider-specific assertion verifier to validate the callback before accepting the token. The verifier is not configured yet, so this transition remains fail-closed. There is no public API route for submitting a token.
- Vault token references are encrypted with AES-256-GCM before being written to the HR domain record payload. Configure `BARKALMO_HR_BENEFICIARY_TOKEN_KEY` as a base64-encoded 32-byte secret in the HR API service's secret environment. Without a valid key, vault verification and payroll token retrieval fail closed.
- Keep the key in the service secret store, not source control or browser configuration. Key rotation requires a controlled re-encryption process before replacing the active key; do not simply rotate it while encrypted records remain.
- The capability catalog migration is proposal-only and has not been applied. Assign the verifier capability only to designated HR verification staff.

## Provider callback adapter contract

To connect the real bank/M-Pesa beneficiary verification provider, configure `BARKALMO_HR_BENEFICIARY_VAULT_MODULE` with an absolute server-side module path. The module must export `createEmployeeBeneficiaryVaultAdapter({env, platform, pool})` and return:

- `verifyCallback({body, headers, requestId})`: verify the provider's actual signature/authentication and replay/timestamp rules, then return a normalized event containing destinationId, employeeId, provider, beneficiaryToken, proofId and verifiedBy. Return null for invalid callbacks.
- `verifyAssertion({destinationId, employeeId, provider, beneficiaryToken, proofId, verifiedBy})`: independently validate the normalized assertion before the HR service encrypts and stores the token.

The callback endpoint is `POST /v1/hr/payment-destinations/vault-callback`. It is intentionally unauthenticated at the Barkalmo session layer because providers cannot sign in; the configured adapter must authenticate every callback. Without the module, the callback returns 503. Do not implement a permissive verifier or accept browser-supplied callback data.
