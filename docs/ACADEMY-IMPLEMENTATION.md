# Academy implementation boundary

Academy is a course-based learning product embedded in the Barkalmo Ecosystem URL space. It is not LMS School. LMS School remains a separate product for school, class, teacher, parent and learner administration.

## Initial persisted domain
- Published course catalogue and tutor attribution.
- Ordered course modules and lessons with structured content.
- Account-linked enrolments with an explicit payment-gated activation state.
- Per-enrolment lesson progress.
- Assessment attempts and completion certificates.
- All learning records are held in the isolated `academy_private` schema, not the HR database and not the central identity database.

## Seeded catalogue
The only seeded catalogue at this stage is the already-defined Digital Marketing programme:
- Beginner: KSh 3,000
- Intermediate: KSh 6,000
- Expert: KSh 7,000
- Facilitator: Agnes Adongo
- Four weekly modules per level.

Week labels are placeholders for the agreed four-week structure; lesson content, assessments and certificate criteria must be authored and approved before publication. No other courses or prices are invented.

## Security and payment boundary
The schema has forced RLS and no direct client table grants. Reads and writes must pass through authenticated server-side product handlers. Enrolment begins as `awaiting_payment`; a customer must not gain lesson access until a verified payment/entitlement event activates it. Payment callbacks must be authenticated, idempotent and reconciled before activation.

## Remaining delivery gates
1. Add public catalogue and authenticated learner enrolment/progress APIs.
2. Add tutor and Academy administrator workflows with explicit capabilities.
3. Build learner, tutor and admin screens on the shared Ecosystem account/session.
4. Add quizzes, grading rules, attendance/session support and certificate issuance/verification.
5. Connect payment and notification outboxes without coupling Academy data to HR.
6. Add tests for authorization, cross-account isolation, payment replay, progress and certificate eligibility.
7. Apply the migration, verify forced RLS, deploy and test the end-to-end flow.

A schema foundation is not a live learning platform or a claim that courses are ready for learners.
