# Phase 38 — Employee onboarding and induction

## Careers-to-HR handoff
HR receives only an authenticated, verified Careers handoff whose offer status is accepted and whose handoff remains pending HR onboarding. Careers remains authoritative for candidate and offer records. Receiving a handoff creates an HR onboarding case only. An HR-authorized reviewer must approve it before an employee record is created. Employee records begin in `onboarding`, never directly in active payroll or product access.

The Careers adapter must implement `getVerifiedAcceptedHireHandoff({handoffId, serviceActor})`, verifying the accepted offer and handoff server-to-server. HR sends a trusted service identity with the dedicated `careers:hire:handoff:verify` permission; candidate-supplied payloads are never treated as proof of acceptance. A duplicate handoff must resolve to the existing case; employee persistence must enforce a unique hireHandoffId.

## Employment record
HR confirms employee number, display name, job title, employment type, start date, approved department, position and optional active reporting manager. Department is inherited from the approved requisition; later changes use the established department-transfer workflow. The employee repository must atomically enforce employee-number and hire-handoff uniqueness.

## Induction checklist
The onboarding case contains tasks for personal details, employment contract, tax/payroll details, equipment handover, security/access training, role training, policy acknowledgements, manager induction and department induction. HR assigns owners and deadlines; task completion or waiver requires a reason and evidence reference. Sensitive personal, tax and bank documents remain in restricted private storage, never in broad team views.

## Documents and equipment
Document records store private file IDs and metadata only. The document adapter must verify ownership, malware scan state, encryption, access controls and retention. Equipment allocation records asset ID, condition, custodian, handover timestamp and acknowledgement reference; return records condition and reason.

## Account activation
The identity service remains separate. HR/IT may request an activation invitation only after the employee record exists, identity is verified and all required onboarding tasks are complete or formally waived. The integration creates an invitation, never stores passwords or copies credentials. It must use an idempotency key for safe retries.

## Permissions and production controls
Permissions are separated for receiving handoffs, HR management, restricted documents, equipment, account activation and read-only onboarding. Audit events are required for all state changes. Repository operations must use atomic expected-version checks and unique constraints. List queries must enforce department/tenant scope before pagination.

## Not production-connected
This phase adds domain contracts, schemas, route declarations, authored tests and an illustrative preview. It does not create live employee records, apply database migrations, connect a live Careers API, provision identity accounts, store documents, issue equipment or activate payroll. Tests have not been executed. Production requires real adapters, mounted gateway routes, transaction/idempotency guarantees, access-control tests and employment/privacy review.
