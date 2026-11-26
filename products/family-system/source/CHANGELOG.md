# Changelog

## 1.8.2 — 2026-11-21

### Added
- Complete leadership vacancy, self-nomination, independent assessment, Integrity Coordinator recommendation and appointment decision APIs and screens.
- Conflict declarations and recusal, two-independent-assessor threshold, and separation of duties for financial approvals.
- Finance transaction and contribution registers, welfare request/review workflows, event creation and attendance, and in-app notifications.
- Annual succession archive snapshots with SHA-256 integrity manifests, archive register, and administrative settings.
- Role defaults plus per-account permission overrides; superadmin bypasses all permission checks and can assign or deny individual permissions.
- Dedicated official workspace and superadmin workbench, including member profile and website page editing.
- New additive database migration 004, applied by the Render start command before the server launches.

### Security and operational notes
- New tables use row-level security and deny direct Supabase Data API access.
- Member-facing vacancy lists expose open vacancies; nomination details and assessment records require governance permissions.
- Automated off-site backups, external SMS delivery, branch-scoped access boundaries, and independent penetration testing remain operational hardening work.


## 1.8.1 — 2026-11-21

### Added
- One-time first-superadmin bootstrap command with bcrypt password hashing and duplicate-admin guard.
- Separate email/password superadmin login and an administrator control centre.
- Admin overview, member activation, account-role assignment (excluding superadmin escalation), announcement publishing and audit viewer.
- Authenticated administrator password change and secure CLI password reset.
- Revalidation of active account status and current role on each authenticated API request.
- Restricted non-public leadership records to authenticated members and kept finance, welfare and disciplinary records outside automatic system-admin access.
- Database migration for administrator password hashes; Render startup now applies migrations before starting the service.

### Security notes
- No default administrator username or password is stored in the repository.
- Bootstrap credentials are supplied through temporary Render environment variables and must be removed after the one-time command.
- The first administrator's private email is used for admin password login and is not falsely marked as a verified member contact.

## 1.8.0 — 2026-11-21

### Added
- Responsive public website and authenticated member portal interface.
- OTP request/verification screens, member overview, directory, succession history and messages.
- Member contribution UI for Paystack M-PESA STK Push and hosted card checkout.
- Payment return verification page and authenticated payment history endpoint.
- Additive database migration for integrity nominations/assessments, governance decisions, family relationships, event attendance and financial approvals.
- Ordered migration execution, JavaScript syntax-check script and GitHub Actions CI workflow.
- Reduced-motion accessibility styling.

### Fixed
- Corrected escaped regular expressions used for OTP date/code validation, Kenyan M-PESA number validation, webhook timestamp parsing and Bearer token extraction.
- Added member branch name to the profile response used by the portal.

### Still required before production
- Live SMS/email OTP delivery and durable OTP/session storage.
- Full administrator and department workflows, plus integrity assessment APIs and screens.
- Private media storage, malware scanning, backup/restore automation and full security testing.
- Paystack test-mode and live-account verification with actual credentials.
