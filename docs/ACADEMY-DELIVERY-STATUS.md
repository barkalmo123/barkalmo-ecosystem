# Academy delivery status

## Delivered
- Public catalogue and learner enrolment request/list APIs.
- Active-enrolment-gated course content and lesson progress.
- Academy administrator course directory and controlled course configuration: title, level, description, fee, currency, pricing state, duration, delivery modes, publication, enrolment window, facilitator display name and tutor account assignment.
- Tutor workspace limited to courses assigned to the signed-in tutor account.
- Tutor module creation, lesson draft authoring, and staff publication controls for modules and individual lessons. Learners receive only published modules and lessons.\n- Assessment authoring for assigned tutors and Academy administrators, with multiple-choice questions, server-only answer keys, configurable pass marks and attempt limits.\n- Learner assessment access for active enrolments, server-side scoring, result feedback and transaction-locked attempt-limit enforcement.\n- Learner learning workspace at `/academy-learning.html?course=<course-key>` with published lessons, lesson completion tracking and assessments.
- Learner payment-reference submission API and portal form. Submissions remain pending review and do not unlock learning access.
- Academy quotation workflow for courses without a published fixed fee.
- Academy staff enrolment queue, payment-reference review, rejection and verified-payment activation.
- Payment activation checks the submitted amount and currency against the course fee or issued quote. Only an authorized verification action activates the enrolment.
- Standalone learner portal at `/academy.html`, staff/tutor workspace at `/academy-operations.html`, and enrolment/payment review workspace at `/academy-enrolments.html`.

## Authorization and data boundaries
- Course management requires `admin:academy:courses:manage`.
- Tutor assignment additionally requires `admin:academy:tutors:manage`.
- Learner/enrolment queue access requires `admin:academy:learners:read`.
- Payment verification requires the dedicated `admin:academy:payments:verify` capability.
- Tutor APIs require `academy:tutor:workspace` and verify that the signed-in account is assigned to the course. A tutor cannot manage another tutor's course.
- All records remain in `academy_private`, separate from HR and other independent projects. The assessment and assessment-attempt tables have RLS enabled and forced.
- The operations APIs use the shared Ecosystem database pool and trusted access resolver; no client-side role claims grant privileges.
- Academy tables retain forced RLS; the backend uses the trusted server-side pool.

## Commercial and course-data safeguards
- The three confirmed Digital Marketing prices remain KSh 3,000 / 6,000 / 7,000, with Agnes Adongo as facilitator and four weekly modules per tier.
- Other catalogue course fees, levels, duration and facilitator details remain unconfirmed until an authorized administrator supplies them. The UI allows these to remain unset.
- Course keys are immutable. Quote-required enrolments remain `awaiting_quote` until a quotation is issued; they then move to `awaiting_payment`.
- Payment references are unique. Learner submissions never activate access. Verification is an explicit staff action and checks exact amount/currency; rejected references leave the enrolment awaiting payment.
- Enrolments snapshot the agreed course fee and currency. Later catalogue price changes do not alter the amount already owed by an enrolled learner; a new quotation is stored on the enrolment.
- The current workflow is a manual payment-reference review process, not an automated M-Pesa, Paystack or bank gateway integration. Automated provider callbacks remain future work.
- Creating a module or lesson does not publish it. Draft lesson content is not available to learners.

- Course session scheduling with tutor-to-course authorization and learner active-enrolment visibility.
- Per-session attendance registers with present/absent/late/excused states; learners can view only their own attendance.
- Completion checks across all published lessons and published assessments; audited administrator override.
- Certificate issuance with unique certificate number and public minimal-data verification page.

## Still pending
- Automated payment gateway integration and reconciliation (provider selection/configuration required).
- Secure upload/download API integration for the private Academy bucket, including file ownership checks, MIME/size validation, signed URLs and staff-only receipt review.
- Rich lesson editor integration for uploaded learning-material attachments.
- Rich assessment types beyond multiple-choice, manual grading and tutor feedback.
- Certificate issuance and public verification.
- Browser-level acceptance testing against the custom domain.

## Latest content-authoring update
- Tutor workspace now offers a structured lesson editor for written instructions and optional HTTPS video and reading-resource links.
- Learner workspace renders those content blocks as readable lesson material rather than exposing raw JSON.
- Private file attachments, signed upload/download URLs and receipt-image uploads are not implemented yet; do not upload sensitive receipts or private learner documents through lesson links.
- These changes are saved on the Academy feature branch and have not been deployed or browser-acceptance tested.


## Private storage foundation (2026-11-27)
- Created the private Supabase Storage bucket `academy-private`; public access is disabled.
- Bucket-level restrictions: 25 MiB maximum per object; PDF, JPEG, PNG and MP4 only.
- Created `academy_private.file_assets` to track lesson materials and payment receipt objects, with purpose/target constraints and forced RLS.
- Revoked direct `anon` and `authenticated` table privileges. No Storage object policies were added, so browser clients cannot upload or read objects directly. The intended access path is a trusted server-side service role after application authorization.
- Applied the database migration to the Barkalmo Ecosystem Supabase project and verified the bucket is private and the metadata table has RLS enabled and forced.
- The storage bucket and metadata schema are foundations only. Upload initialization/finalization, signed downloads, malware scanning/quarantine, and receipt attachment to payment review are not yet implemented. Do not represent uploads as available until those server routes are deployed and tested.
- Migration source: `supabase/migrations/20261127000000_academy_private_storage_foundation.sql`.

- New API dispatcher: `src/academy/academy-file-http.js`; routes: `POST /api/academy/file-uploads`, `POST /api/academy/files/:id/finalize`, and `GET /api/academy/files/:id/download`.
- Learner portal now allows a learner to attach a PDF/JPEG/PNG receipt to their own payment submission while it remains pending review. Finance staff can open a time-limited signed link from the enrolment review queue.
- Tutor/admin lesson-material upload initialization is supported by the API; learner access to available lesson files is restricted to active/completed enrolments. The tutor-facing upload UI and lesson-content attachment rendering remain pending.
- API storage requires the server-only `SUPABASE_SERVICE_ROLE_KEY` environment variable alongside `SUPABASE_URL`. This key must never be exposed to browser code. The key has not been read or configured by this implementation.
- Upload declarations and Storage metadata are checked against the allowed MIME labels and declared size. This is not a malware scan or cryptographic file-content inspection.
- Changes remain on `academy-schedules-attendance-certificates`; they have not been deployed or browser-acceptance tested.

- Tutor workspace now exposes a per-lesson private materials manager. Tutors/admins can upload PDF, JPEG, PNG and MP4 files (25 MB maximum) through signed uploads and open existing materials through short-lived signed downloads.
- Learner lesson payloads now include only available private materials attached to published lessons. The learner workspace renders a download action; the API rechecks active/completed enrolment and that both lesson and module are published before signing the download.
- Upload finalization now downloads the stored object server-side and checks exact byte count, Storage-reported MIME type, and basic file signatures (PDF/JPEG/PNG/MP4). Invalid objects are removed where possible and metadata is marked quarantined. This is basic file-type validation, not antivirus or malware scanning.
- The finance receipt flow remains separate from lesson-material access. A finance capability may view payment receipts but cannot thereby access lesson files.
