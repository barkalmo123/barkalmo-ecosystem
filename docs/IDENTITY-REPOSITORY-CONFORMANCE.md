# Phase 16 — Identity Repository Conformance

## Purpose

This document turns the Phase 15 storage-neutral repository contract into an acceptance suite for the separate identity/database project. It does not implement storage, choose a database engine, or authorize a migration.

## Required implementation behavior

- Enforce issuer + providerSubject uniqueness in the storage engine, not with application-only check-then-insert.
- Make account creation plus first identity mapping atomic.
- Make identity linking atomic and reject reassignment to another account.
- Make refresh-token rotation single-use under concurrent requests.
- Make session and account-wide revocation durable and visible to every API instance.
- Keep audit events append-only and secret-free.
- Fail closed when storage, verification, authorization or revocation state cannot be established.
- Return stable machine-readable errors from `contracts/identity-service/error-codes.json`.

## Conformance suite

The machine-readable cases in `contracts/identity-service/conformance-vectors.json` are required acceptance scenarios. The database project should implement engine-specific tests for every vector, including concurrency tests using multiple independent connections/processes where applicable.

A passing implementation must demonstrate:
1. Atomic uniqueness under concurrent registration and linking.
2. No email-based account merge.
3. One-time refresh-token rotation and replay handling.
4. Cross-instance revocation visibility.
5. Append-only audit behavior without secrets.
6. No leakage of product business records through identity APIs.

## Error handling

The error-code catalogue defines stable external semantics. Internal database exceptions must be mapped to safe errors and correlated with a request ID. Never expose stack traces, SQL, provider credentials, raw tokens or token hashes.

For retryable failures, clients must use bounded backoff. For uncertain transaction outcomes, the server must read authoritative state before retrying a non-idempotent operation.

## Product boundary

The identity store owns shared account identity, verified external identity links, central sessions and identity-security audit events only. Merchant commerce, Academy, LMS School, Community Hub, Code Studio, Careers and all other product business records remain in their respective systems.

## Status and blockers

- Ecosystem-side acceptance contract and preview: authored in Phase 16.
- Separate identity database implementation: blocked until its repository is available through the connected GitHub installation.
- Database engine and transaction model: intentionally unspecified.
- Tests: vectors are acceptance requirements, not evidence that the database implementation has passed.
- No migrations, production data, provider configuration or deployment were changed.
