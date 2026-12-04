# Legacy module data migration map

Date: 2026-12-04
Status: design baseline; no migration executed

This map records the source data boundaries discovered through the connected Supabase projects and the target Ecosystem ownership boundaries. It is not an instruction to copy data directly.

## LMS School

Source project: the separate legacy LMS Supabase project, Postgres 17, public schema.

### Source families

| Source tables | Target owner / domain | Migration rule |
|---|---|---|
| `users`, `settings`, `activity_log` | `identity_private` and LMS audit/configuration in `lms_private` | Never import password hashes as active Ecosystem credentials. Preserve legacy user UUID as source key; map central account only with verified proof. Keep audit history immutable. |
| `schools`, `school_memberships`, `barkalmo_account_links` | `lms_private.schools`, memberships and central-account links | Preserve school UUIDs, membership history and owner identity. Enforce one active central account mapping per school/user. |
| `school_academic_years`, `school_terms`, `school_classes`, `school_subjects`, `school_fee_structures` | `lms_private` academic catalogue | Preserve IDs and school ownership; verify every referenced parent belongs to the same school. |
| `school_students`, `school_staff` | `lms_private` student/staff | Preserve admission/staff numbers and school-scoped uniqueness. Avoid importing guardian/staff identity as an Ecosystem login without verified identity proof. |
| `school_attendance`, `school_assessments`, `school_results` | `lms_private` academic records | Preserve source IDs and timestamps; validate that student, class, assessment and subject references all resolve within the same school. |
| `school_invoices`, `school_payment_records`, `school_payment_methods` | `lms_private` tenant billing | Preserve invoices and provider references exactly. Payment methods are tenant-owned; secrets must be re-encrypted with the Ecosystem-managed key, never copied as plaintext. Reconcile payment records before marking paid. |
| `school_preview_sessions`, `school_preview_credentials` | `lms_private` preview | Do not migrate active preview passwords. Revoke legacy sessions; create new short-lived preview sessions only through central superadmin. |
| `levies`, `payments`, `salaries` | LMS finance | Require row-level mapping and reconciliation; do not infer a school from class or registration strings alone. |
| `marks`, `homework`, `submissions`, `comments`, `remarks`, `lessons`, `meetings`, `calendar_events`, `timetable`, `requirements`, `attendance` | LMS academics | Retain legacy IDs; resolve teacher/student/class references before tenant assignment. Ambiguous records go to a quarantine report, not a guessed school. |
| `forum_posts`, `game_permits`, `exams`, `exam_questions`, `exam_attempts`, `proctor_snips` | LMS learning and assessment | Preserve attempts, marking JSON and proctor evidence with strict retention and access controls. Validate all exam/attempt relationships and private object paths. |
| `career_profiles`, `career_jobs`, `career_applications`, `career_history`, `career_votes`, `career_notifications`, `career_certs`, `career_subscribers`, `career_messages`, `career_updates` | Careers module only | These tables are not LMS school data. Route them through the Careers migration plan; never mix them into LMS tenants. |

### LMS cutover order

1. Build a reviewed `lms_private` schema and central-account/tenant model.
2. Export source table counts, constraints, indexes, function definitions and object-storage manifests.
3. Take a recoverable source backup and verify restore.
4. Build a deterministic source-ID to target-ID mapping (prefer preserving UUIDs).
5. Import reference/catalogue records before dependent student/assessment/payment rows.
6. Quarantine ambiguous tenant ownership, orphaned references and unverifiable payments.
7. Reconcile counts and payment balances by school before allowing writes.
8. Reconcile central identities through verified proof-of-control; never email-match automatically.
9. Enable tenant-scoped authorization and RLS, test cross-tenant denial, then run read-only comparison.
10. Cut over only after acceptance; retain the legacy source read-only for the agreed rollback window.

## Money Market

Source project: the separate legacy Money Market Supabase project, Postgres 17, public schema.

| Source table | Target owner / domain | Migration rule |
|---|---|---|
| `users` | `money_market_private.investor_profiles` + central identity mapping | Do not migrate local password hashes or local role authority. Preserve client number and referral code as immutable legacy references; map account ownership through verified identity proof. |
| `settings` | `money_market_private.configuration_versions` | Preserve historical settings and effective values; require admin review before activating current rates, fund index or limits. |
| `investments` | `money_market_private.investments` | Preserve source investment UUID, plan, principal, Paystack reference, paid timestamp, purchase fund index, used/withdrawn values and referral attribution. Unique provider reference remains mandatory. |
| `withdrawals` | `money_market_private.withdrawal_requests` and ledger settlements | Preserve status, approval actor/time and payout reference. Reconcile every paid withdrawal against provider payout evidence and journal postings. |
| `reset_codes` | Central identity only | Expired reset codes must not be migrated. Require new central password recovery; do not import hashes. |
| `messages` | `money_market_private.support_messages` | Preserve consent and privacy requirements; restrict access to assigned support roles. |
| `audit_log` | `money_market_private.audit_events` | Append-only import with original actor/event/time and source marker. |
| `assist_grants` | `money_market_private.assisted_access_grants` | Revoke all source grants at cutover. New grants must be explicit, time-limited, revocable and scope-bound. |

### Money Market cutover order

1. Build dedicated `money_market_private` schema and independent financial ledger. Do not reuse Commerce ledger.
2. Reconcile fund-index history, plan pricing, referral rewards and all investment principal/withdrawal balances.
3. Preserve the recovered atomic `request_withdrawal` rules: investment row lock, three-day activation, KES 100 minimum, Nairobi-day withdrawal cap, pending reservations and atomic request insert.
4. Add idempotent Paystack event intake with signature verification and immutable event storage.
5. Post balanced ledger journals atomically for investment capture, withdrawal reservation, payout, reversal and referral reward.
6. Import opening balances and investment units only after independent reconciliation sign-off.
7. Test duplicate webhook, concurrent withdrawal, retry, rejected payout, reversal, consent expiry and cross-account denial.
8. Keep legacy routes read-only until totals reconcile and rollback is proven.

## Global rules

- Source databases remain authoritative until a signed-off cutover.
- Do not bulk copy passwords, API keys, payment secrets, preview credentials or active reset tokens.
- Preserve source IDs and source-system references for auditability.
- Use deterministic, restartable batches and idempotency keys.
- Record imported, skipped, quarantined and reconciled counts per table.
- Do not delete or mutate source rows during migration.
- Do not deploy or apply target migrations as part of this design-only step.
