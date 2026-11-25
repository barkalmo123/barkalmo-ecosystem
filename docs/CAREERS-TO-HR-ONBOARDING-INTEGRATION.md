# Careers → HR onboarding integration

## Boundary
Careers remains the owner of candidate profiles, applications, vacancy workflows and offers. HR remains the owner of employee records, onboarding tasks and employment lifecycle. This adapter carries a versioned accepted-hire event between the products; it does not merge their databases.

## Event contract
- Type: `careers.hire.approved`
- Schema version: `1`
- Required references: handoff, application, offer, candidate account, vacancy, approved position and department.
- Required decision data: accepted offer status, employment type, start date and approving actor.
- Hobbies, CV contents, match scores and candidate assessment notes are not copied into HR by this contract.

## Processing
1. The event gateway authenticates the Careers producer. The adapter refuses calls unless `producerVerified: true` is supplied by that trusted gateway.
2. Only accepted offers are eligible.
3. A durable idempotency adapter claims the event key and runs HR case creation once.
4. HR receives stable source references and employment setup fields, not a copy of the Careers database.
5. An audit record is emitted after HR confirms case creation.

## Required production adapters
- Signed/authenticated event transport and producer identity.
- Durable idempotency store with atomic claim/commit semantics.
- HR onboarding service backed by the HR database.
- Durable audit and retry/dead-letter handling.
- Reconciliation for a handoff whose HR creation succeeds but audit/outbox confirmation fails.

The test file specifies contract behavior but has not been executed here. The adapter is not mounted to the live Careers approval route or an event worker yet. A trusted event gateway must be the only caller allowed to set `producerVerified`.
