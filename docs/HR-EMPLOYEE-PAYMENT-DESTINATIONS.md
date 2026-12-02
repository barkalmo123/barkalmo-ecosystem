# Employee payment destination safeguards

The employee destination workflow separates enrollment from payment authorization.

- Employees request an M-Pesa or bank destination using a non-sensitive display label. The request API does not accept account numbers, phone numbers, PINs, credentials, or beneficiary tokens.
- A trusted vault/provider integration must verify the beneficiary and supply an opaque token through the internal `verifyFromVault` interface. This is not an employee or HR dashboard operation.
- Employee-facing results contain only provider, status, safe masked label, timestamps and version. The opaque beneficiary token is never returned by the service's public methods.
- Payroll disbursement may use only a verified opaque token.
- Destination verification does not approve payroll, authorize a disbursement, or mark any payment paid.
- The provider/vault adapter, callback authentication, and live end-to-end verification remain deployment prerequisites. Until configured, destination verification and payroll payout fail closed.
