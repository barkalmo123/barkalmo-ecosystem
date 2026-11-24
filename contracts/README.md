# Integration Contracts

All cross-product communication must be explicit and versioned. Contracts in this directory describe interfaces; they do not imply that a service endpoint already exists.

## Contract requirements

Each contract must specify:
- contract name and semantic version;
- owning product and consuming products;
- authentication and authorization requirements;
- request and response schemas;
- error codes and retryable conditions;
- timeout and idempotency behavior;
- personal-data classification and retention;
- compatibility and deprecation policy.

Prefer additive, backward-compatible changes. Breaking changes require a new major contract version and a migration plan. Never put credentials or live customer data in examples.
