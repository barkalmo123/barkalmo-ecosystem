# Offline Company HR task-update idempotency

## Scope
This migration belongs only to the dedicated Barkalmo HR database. It must not be applied to the central ecosystem or investor database.

Apply after the HR foundation and `030_hr_domain_records.sql`:
- `database/hr/migrations/20261220190000_hr_team_work_update_idempotency.sql`

The HR application role must be a member of `barkalmo_hr_app`, have schema usage, and have SELECT/INSERT on `hr_private.team_work_update_operations`. The table is protected by RLS; only the HR backend role receives the explicit policy and grants.

## Request contract
An offline task PATCH includes:
- `operationId`: stable UUID generated once when the queue item is created;
- `workItemId`, `status`, `reason`, and `expectedVersion`.

The client must reuse the same operation ID and exact payload on every retry. A new user edit is a new operation and receives a new UUID.

## Server transaction
The HR repository takes a transaction-scoped advisory lock for actor + operation ID, checks for a previous request, and either:
- returns the original stored response when the request hash matches;
- rejects reuse of the operation ID with a different request; or
- checks the work-item version, updates the work item, appends its audit event, stores the idempotency response, and commits all three atomically.

A missing idempotency table or insufficient database privileges must keep the HR adapter disabled at startup. If a request supplies an operation ID but the repository cannot provide persistent idempotency, the API fails closed with HTTP 503. The client must not interpret this as an accepted update.

## Release validation
Before enabling automatic synchronization, add and pass integration tests against PostgreSQL for:
1. same operation ID + same body returns the same response and creates one audit event;
2. same operation ID + different body returns 409;
3. concurrent duplicate requests create one task update and one audit event;
4. commit followed by simulated lost response and retry returns the stored response;
5. stale expected version returns 409 and creates no idempotency record;
6. a different account cannot replay another actor's result;
7. department-scope and permission checks are enforced before the repository is called;
8. missing migration or grants causes HR adapter startup to fail closed.

The existing queue remains manual-sync only until those PostgreSQL integration tests and all reconnect/account-switch/device acceptance tests pass. Never enable automatic transport solely because the browser queue stores UUIDs.
