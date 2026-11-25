# Careers administration HTTP API

This handler exposes the administrative workflows through the existing Careers domain services. It does not create a second recruitment database or bypass domain authorization.

## Contract
- `GET /api/admin/careers/applications?vacancyId=&stage=` — recruiter-scoped application listing.
- `POST /api/admin/careers/vacancy-drafts` — AI-assisted draft generation from a workforce-approved requisition brief.
- `PATCH /api/admin/careers/vacancy-drafts/:draftId` — versioned draft editing.
- `POST /api/admin/careers/vacancy-drafts/:draftId/approve` — explicit approval and publication through Recruitment service.
- `POST /api/admin/careers/applications/:applicationId/stage` — controlled stage transition with reason and expected version.
- `POST /api/admin/careers/applications/:applicationId/interviews` — interview scheduling.
- `POST /api/admin/careers/applications/:applicationId/assessments` — structured scored assessment.
- `POST /api/admin/careers/applications/:applicationId/offers` — offer drafting.
- `POST /api/admin/careers/offers/:offerId/approve` — offer approval.
- `POST /api/admin/careers/applications/:applicationId/hire-handoff` — approved accepted-hire handoff to HR.

## Controls
All requests require a verified bearer token and CSRF/origin verification for mutations. Actor identity comes from the verified token subject. Domain services remain responsible for fine-grained permission checks, requisition approval, stage transitions, offer approval and accepted-offer verification. AI drafts are never auto-published.

## Not live
The handler is framework-neutral and is not mounted. It requires a production identity verifier, CSRF/origin policy, Careers and HR repositories, route-level rate limiting, monitoring and deployment. Tests are authored but not executed.
