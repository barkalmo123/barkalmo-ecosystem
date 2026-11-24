# Security Policy

## Security principles

- Apply least privilege to users, services, tokens and repository automation.
- Keep credentials, API keys, private keys and personal data out of source control, logs and issue reports.
- Validate identity tokens cryptographically and verify issuer, audience, expiry and authorized party where applicable.
- Authorize every product operation at the owning service; a shared login is not blanket authorization.
- Validate and verify payment webhooks server-side; use idempotency and reconciliation.
- Validate uploaded files, enforce size/type limits, and store them outside executable paths.
- Use HTTPS for service communication and secure cookie/session settings.
- Record security-relevant administrative actions without logging secrets.
- Minimize personal data and define retention and deletion behavior.
- Keep dependencies updated and run automated security checks.

## Reporting

Do not publish exploitable vulnerabilities, credentials or personal data in public issues. Report security concerns privately to the Barkalmo project maintainers through an approved private channel.

## Delivery safeguards

Do not deploy to production, change DNS, rotate production secrets, or alter existing product infrastructure as part of routine repository commits. Such actions require an explicit plan and approval.
