# Phase 17 — Usage Metering and Atomic Quota Reservations

## Scope

This adds the ecosystem-side orchestration service for metered features such as AI generations, image exports, custom-domain operations and builder usage. The effective plan is loaded from a trusted server-side entitlement repository. The browser cannot supply authoritative plan, quota or usage values.

## Reservation lifecycle

1. Authenticate the Barkalmo account and authorize the product operation.
2. Load the effective plan and plan version from a trusted repository.
3. Call `reserveAtomically` with account, product, feature, units, plan snapshot/version and an idempotency key.
4. The repository enforces the quota and creates or replays a durable reservation in one atomic operation.
5. Perform the metered work only after a confirmed reservation.
6. Commit the reservation on successful completion, or release it when the work is cancelled or fails before consumption.
7. A separate expiry/reconciliation worker must recover abandoned reservations.

## Repository contract

`reserveAtomically({ accountId, productId, feature, units, plan, planVersion, idempotencyKey, requestedAt })`

The storage implementation must:
- Enforce quota against committed usage plus unexpired reservations under concurrency.
- Scope idempotency keys to the account/product/feature operation.
- Return the original reservation for a valid replay, not double-charge usage.
- Reject a key reused with a different request payload.
- Lock or serialize quota consumption so parallel requests cannot overspend.
- Persist reservation expiry and lifecycle state.
- Commit and release idempotently and account-scope every mutation.
- Record immutable usage events or provide an append-only event interface.
- Define how plan changes affect existing reservations.

## Failure behavior

- No active plan: fail closed.
- Quota exhausted or feature excluded: return a safe denial.
- Reservation store unavailable or uncertain: do not perform the metered work.
- Commit/release failure: preserve the reservation for reconciliation; do not silently report success.
- Browser retries: reuse the same idempotency key for the same logical operation.

## Boundaries and status

This is an orchestration module and repository contract only. It does not create a billing database, charge customers, issue refunds, connect Paystack/M-Pesa, or implement payment subscriptions. It does not assume PostgreSQL or any other database engine. A durable atomic repository, expiry worker, usage ledger, billing integration and staging concurrency tests remain required.
