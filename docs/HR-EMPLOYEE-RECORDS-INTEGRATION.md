# Phase 39 — Employee records and organizational integration

## Authority and boundaries
The HR employee repository remains the authoritative employment record. Other products keep their own databases and consume versioned lifecycle events through product-owned adapters. The relay never writes directly into another product's database.

## Event contract
The event allowlist carries employeeId, event type, lifecycle version, employment status, department/position/manager references, effective time and a source reference. Salary, bank details, national ID, tax PIN, personal email, CV contents and document data are expressly excluded. The JSON schema rejects unknown fields.

Supported events cover employee creation/onboarding, activation, department transfer, status changes, exit start, termination and retirement. Producers must publish only after the corresponding HR transaction commits. The idempotency key should include employee ID and lifecycle version, e.g. employeeId:v7.

## Consumer responsibilities
- Employee dashboard: refresh the employee's own permitted profile and status.
- Payroll: update eligibility/status only; retain pay-period cut-offs, effective dates, approval controls and statutory calculations. No payment is initiated by this relay.
- Careers: reconcile approved position requisitions and vacancy state. A vacancy is never published solely because an employee exits; HR/workforce approval and normal vacancy approval remain mandatory.
- Collaboration: provision/update team membership and role context using its own authorization policy.
- Equipment: update assignment/return workflows; asset custody remains in its own system.
- Identity: request account/product-access changes using its own verified account mapping and revocation controls. HR events do not carry credentials or session tokens.

## Delivery and persistence guarantees
The outbox adapter must implement durable create-if-absent on idempotencyKey, due-event leasing/claiming, atomic version checks on delivery updates, and retry scheduling. Each consumer must be idempotent on (eventId, idempotencyKey) and reject stale lifecycleVersion values. The current relay retries the event when any consumer fails; adapters must tolerate repeat delivery to consumers that already succeeded. Production should use a durable queue/outbox worker, dead-letter review, metrics and reconciliation.

## Security and deployment
Routes are declarations only and require mounting behind trusted identity/capability middleware. No DB adapter, event broker, product consumer, identity provider or production worker is connected in this phase. Tests are authored but not executed here. The HR producer hooks must be added to the committed lifecycle transaction handlers before this relay can reflect live changes.
