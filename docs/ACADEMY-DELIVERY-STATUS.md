# Academy delivery status

## Implemented in this phase
- Public course catalogue API.
- Signed-in learner enrolment request API and learner request list.
- Course content endpoint that requires an active/completed enrolment.
- Lesson progress endpoint scoped to the signed-in learner and active enrolment.
- Quote-pending status for courses without an approved price; payment-pending status for fixed-fee courses.
- A standalone Academy portal page at `/academy.html`, included in the Vite production build and linked from the home page's Academy section and product card.

## Access and payment controls
- A course request is not a grant of access.
- Courses without a fee enter `awaiting_quote`; fixed-fee courses enter `awaiting_payment`.
- No API in this phase can mark an enrolment paid or active. That requires a later verified payment/entitlement integration.
- Lesson content is denied until a trusted activation changes the enrolment to active.
- Lesson progress cannot be changed unless the learner owns an active enrolment; completed lessons cannot be reverted to in-progress.

## Database
- Academy records live in `academy_private`, separate from HR.
- RLS is enabled and forced for all seven Academy tables. Direct access by public, anon and authenticated database roles is revoked; server-side API uses the trusted service role pool.

## Not yet delivered
- Payment reconciliation and activation.
- Tutor and Academy administrator workspaces.
- Course authoring and content upload.
- Approved syllabi, course-level breakdowns, schedules, prerequisites and facilitator assignment for the ten catalogue entries without confirmed details.
- Assessments, grading, certificate issuance and verification.
- Live end-to-end browser testing against the deployed custom domain.
