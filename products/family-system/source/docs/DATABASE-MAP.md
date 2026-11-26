# Database map — BFHMS v1.8

- Identity and family structure: `family_members`, `user_accounts`, `family_branches`, `family_relationships`
- Governance and succession: `leadership_positions`, `leadership_terms`, `leadership_departures`, `leadership_badges`, `leader_profiles`
- Leadership integrity workflow data: `leadership_nominations`, `integrity_assessments`, `integrity_recommendations`, `governance_decisions`
- Communications: `leader_contact_requests`, `internal_messages`, `system_notifications`
- Member activity: `posts`, `achievements`, `media_attachments`
- Finance: `financial_transactions`, `financial_approvals`, `donations`, `payments`
- Departments and events: `welfare_requests`, `disciplinary_cases`, `family_events`, `event_attendance`, `meeting_minutes`
- Publishing: `announcements`, `website_pages`
- Records protection: `audit_logs`, `annual_archives`, `backup_records`

The schema separates personal member details from public leader-profile fields and keeps welfare and disciplinary records in dedicated tables. Database tables are not, by themselves, proof that every corresponding screen or workflow has been implemented. Review API authorization and production controls before granting access to sensitive records.

## Migrations

- `database/schema.sql` — baseline schema and Paystack payment tables.
- `database/migrations/001_v1_8_governance.sql` — v1.8 integrity, family relationship, attendance and financial approval structures.

Run `npm run db:init` to apply the base schema and ordered migrations. Back up existing family data first.
