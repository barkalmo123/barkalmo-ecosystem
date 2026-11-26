# Academy delivery status

## Delivered
- Public catalogue and learner enrolment request/list APIs.
- Active-enrolment-gated course content and lesson progress.
- Academy administrator course directory and controlled course configuration: title, level, description, fee, currency, pricing state, duration, delivery modes, publication, enrolment window, facilitator display name and tutor account assignment.
- Tutor workspace limited to courses assigned to the signed-in tutor account.
- Tutor module creation and lesson draft authoring with structured JSON content and estimated lesson time.
- Lesson publication controls; lessons are created unpublished and only published after staff review.
- Standalone learner portal at `/academy.html` and staff/tutor workspace at `/academy-operations.html`.

## Authorization and data boundaries
- Academy administrator operations require the existing trusted `admin:products:manage` capability.
- Tutor operations require `academy:tutor:manage` and verify the signed-in account is assigned to the course. A tutor cannot manage another tutor's course.
- All records remain in `academy_private`, separate from HR and the independent Family System, LMS School and Barkalmo DB.
- The operations API uses the shared Ecosystem database pool and trusted access resolver; no client-side role claims grant privileges.
- Academy tables retain forced RLS; the backend uses the trusted server-side pool.

## Commercial and course-data safeguards
- The three confirmed Digital Marketing prices remain KSh 3,000 / 6,000 / 7,000, with Agnes Adongo as facilitator and four weekly modules per tier.
- Other catalogue course fees, levels, duration and facilitator details remain unconfirmed until an authorized administrator supplies them. The UI explicitly allows these to remain blank.
- Course keys are immutable. Fixed-price courses must use a configured fee; quote-required courses remain without a fixed fee.
- Creating a module or lesson does not publish it. Draft lesson content is not available to learners.

## Still pending
- Verified payment reconciliation and enrolment activation.
- Module publication workflow and richer lesson editor / secure attachments.
- Assessment authoring, grading, tutor feedback, learner schedules and attendance.
- Certificate issuance and public verification.
- Browser-level acceptance testing against the custom domain.
