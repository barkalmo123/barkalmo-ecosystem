# Phase 40 — HR lifecycle producer integration

## Connected producer hooks
The employee operations service can now publish lifecycle events after successful employee creation, department transfer and employment-status changes. The Careers-to-HR onboarding approval path publishes employee.onboarding_started only after both the employee record and onboarding case have been persisted. Account invitation creation is deliberately not treated as activation: an employee remains onboarding until an explicit HR status transition to active.

The exit service publishes employee.exit_started after the exit case is created, and publishes the appropriate termination, retirement or general status event after the employee lifecycle update succeeds. Exit-start events use a separate exit-case idempotency key because they do not mutate the employee record version.

## Configuration
Inject the Phase 39 lifecycle relay as lifecycleEventPublisher and a trusted server-side lifecycleEventActor into the employee operations, onboarding and exit service factories. The service actor must hold hr:employee-events:publish. Never accept this actor identity from a browser request.

## Commit and failure semantics
Each producer calls the relay only after its authoritative HR repository operation commits. A recorded event returns a recorded state where applicable. If outbox publication fails after the HR commit, the business operation remains committed and returns pending_reconciliation (or records an audit marker in workflows without a status field). A reconciliation worker must locate missing events from HR audit/version history and publish with the same deterministic idempotency key.

For true atomicity, the production HR database should write the employee mutation and an outbox row in the same database transaction. Until that transactional adapter is implemented, post-commit publication plus reconciliation is a deliberate transitional saga, not a claim of atomic delivery.

## Activation and exits
An invitation to activate an identity account is not proof that employment is active. Only the explicit HR lifecycle transition to active emits employee.activated. An exit request emits employee.exit_started without changing employment status. The effective exit publishes employee.terminated, employee.retired or employee.status_changed for resignation after the employee repository confirms the new version.

## Outstanding production work
No database transaction adapter, durable outbox implementation, queue worker, reconciliation job, consumer endpoint or production gateway mount is connected here. Tests are authored but not executed in this environment.
