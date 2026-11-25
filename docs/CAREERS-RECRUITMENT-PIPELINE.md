# Phase 36 — Recruitment and applicant management

## What this adds
A Careers-domain recruitment service for publishing approved vacancies, candidate applications, screening, shortlisting, interview scheduling, structured assessments, confidential offer approvals and an approved hire handoff to HR onboarding.

## Workforce connection
A vacancy cannot be published from an arbitrary job advert. Careers asks the workforce adapter for an approved requisition tied to a position. Careers stores its own vacancy and applicant data; it does not merge candidate records into the HR employee database.

## Candidate experience
- Public vacancy discovery returns published, open vacancies only.
- Applicants submit against a verified applicant identity and cannot create duplicate applications for the same vacancy.
- Applicants can withdraw only their own application.
- Candidate profile fields are minimized in this first contract. CV storage, consent, retention and secure document scanning require separate storage/security adapters.

## Recruitment controls
- Stage transitions are explicitly constrained.
- Interview panels and assessment scorecards are recorded.
- Offers are confidential and require a separate permission to read/approve.
- Only an accepted approved offer can enter the authorized hire-handoff process.
- The handoff creates a pending HR onboarding record; it does not silently create an employee or payroll record.

## Repository and integration requirements
The Careers repository must enforce applicant ownership, unique (vacancyId, applicantId), optimistic version updates, private candidate documents, audit durability and role-scoped reads before pagination. The workforce adapter must verify approved requisitions server-side. The HR onboarding adapter must separately validate and accept handoffs.

## Production gates
This is a domain contract and route declaration, not a deployed Careers application. Durable repository adapters, secure CV/document storage, consent and retention policies, applicant notifications, rate limiting, gateway mounting, HR onboarding receiver, tests execution and Kenya employment/privacy review remain outstanding. Never expose candidate details or offer amounts in public vacancy listings.
