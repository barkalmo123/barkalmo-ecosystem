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

## HR service adapter alignment

- Added `src/integrations/hr-onboarding-adapter.js`. It adapts the event consumer's `createOnboardingCase` contract to HR's existing `receiveAcceptedHire` service method.
- The bridge deliberately passes only the stable Careers handoff ID. HR then calls its authenticated Careers verification adapter again and independently checks the accepted offer, applicant, position, department and pending handoff before creating an HR case.
- Candidate profile contents, CV data, hobbies, match scores and assessment notes are not accepted from the event as HR authority.
- Fixed strict ISO `YYYY-MM-DD` validation in the event schema guard and added malformed-date coverage.
- Added adapter tests for verified service-actor use, rejection of unknown sources/missing references, and missing persisted HR results.

The bridge is now contract-aligned in code, but it is not yet composed into the running event gateway or worker. The integration service actor, HR repository, Careers verification client, durable idempotency implementation and retry/dead-letter worker remain deployment dependencies. Tests are authored, not executed in this environment.
