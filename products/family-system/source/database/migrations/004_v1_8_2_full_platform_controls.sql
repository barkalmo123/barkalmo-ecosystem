-- BFHMS v1.8.2: complete governance workflows and granular authorization.
BEGIN;
CREATE TABLE IF NOT EXISTS governance_vacancies (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), position_id UUID NOT NULL REFERENCES leadership_positions(id),
 office_level TEXT NOT NULL CHECK(office_level IN ('central','branch')), branch_id UUID REFERENCES family_branches(id),
 seats INT NOT NULL DEFAULT 1 CHECK(seats BETWEEN 1 AND 20), description TEXT NOT NULL,
 eligibility_criteria JSONB NOT NULL DEFAULT '[]', opens_at TIMESTAMPTZ NOT NULL DEFAULT now(), closes_at TIMESTAMPTZ,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','open','screening','assessment','recommendation','approval','filled','cancelled')),
 confirmed_by UUID REFERENCES user_accounts(id), created_by UUID REFERENCES user_accounts(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE leadership_nominations ADD COLUMN IF NOT EXISTS vacancy_id UUID REFERENCES governance_vacancies(id);
ALTER TABLE leadership_nominations ADD COLUMN IF NOT EXISTS appeal_notes TEXT;
ALTER TABLE leadership_nominations ADD COLUMN IF NOT EXISTS appointed_term_id UUID REFERENCES leadership_terms(id);
CREATE INDEX IF NOT EXISTS idx_vacancies_status ON governance_vacancies(status,closes_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_nomination_vacancy_member_unique ON leadership_nominations(vacancy_id,member_id) WHERE vacancy_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS member_contributions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), member_id UUID NOT NULL REFERENCES family_members(id),
 contribution_type TEXT NOT NULL, amount_kes NUMERIC(14,2) NOT NULL CHECK(amount_kes>0), due_date DATE, period_label TEXT,
 status TEXT NOT NULL DEFAULT 'pledged' CHECK(status IN ('pledged','part_paid','paid','waived','overdue')),
 notes TEXT, recorded_by UUID REFERENCES user_accounts(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contributions_member ON member_contributions(member_id,due_date DESC);
CREATE TABLE IF NOT EXISTS role_permissions (
 role TEXT NOT NULL, permission TEXT NOT NULL, granted BOOLEAN NOT NULL DEFAULT true,
 updated_by UUID REFERENCES user_accounts(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(role,permission)
);
CREATE TABLE IF NOT EXISTS account_permissions (
 user_id UUID NOT NULL REFERENCES user_accounts(id) ON DELETE CASCADE, permission TEXT NOT NULL, granted BOOLEAN NOT NULL,
 granted_by UUID REFERENCES user_accounts(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(user_id,permission)
);
CREATE TABLE IF NOT EXISTS welfare_reviews (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), request_id UUID NOT NULL REFERENCES welfare_requests(id),
 reviewer_user_id UUID NOT NULL REFERENCES user_accounts(id), decision TEXT NOT NULL CHECK(decision IN ('approve','decline','return')),
 approved_amount NUMERIC(14,2), notes TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS notification_delivery_log (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), notification_id UUID REFERENCES system_notifications(id),
 channel TEXT NOT NULL DEFAULT 'in_app', destination TEXT, status TEXT NOT NULL DEFAULT 'queued',
 provider_reference TEXT, error_message TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS system_settings (
 setting_key TEXT PRIMARY KEY, setting_value JSONB NOT NULL DEFAULT '{}',
 updated_by UUID REFERENCES user_accounts(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS archive_items (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), archive_year INT NOT NULL, category TEXT NOT NULL, title TEXT NOT NULL,
 description TEXT, source_table TEXT, source_id UUID, visibility TEXT NOT NULL DEFAULT 'restricted',
 checksum TEXT, archived_by UUID REFERENCES user_accounts(id), archived_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_archive_items_year ON archive_items(archive_year,category);
INSERT INTO role_permissions(role,permission) VALUES
('patron','governance.read'),('patron','governance.assessments.read'),('patron','governance.vacancies.manage'),('patron','governance.appointments.propose'),
('secretary','members.read'),('secretary','members.manage'),('secretary','governance.read'),('secretary','governance.nominations.manage'),('secretary','events.manage'),('secretary','announcements.manage'),
('integrity_coordinator','governance.read'),('integrity_coordinator','governance.assessments.read'),('integrity_coordinator','governance.recommend'),
('integrity_assessor','governance.read'),('integrity_assessor','governance.assessments.read'),('integrity_assessor','governance.assessments.submit'),
('finance','finance.read'),('finance','finance.transactions.manage'),('finance','finance.contributions.manage'),('finance','finance.approvals.submit'),
('welfare','welfare.read'),('welfare','welfare.requests.manage'),('welfare','welfare.reviews.submit'),
('organizing','events.read'),('organizing','events.manage'),('organizing','events.attendance.manage'),
('disciplinary','disciplinary.read'),('disciplinary','disciplinary.cases.manage'),
('member','governance.read'),('member','events.read')
ON CONFLICT(role,permission) DO NOTHING;
-- Enable RLS on the newly created tables and block direct Supabase Data API access.
DO $bfhms$
DECLARE t record;
BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='bfhms'
 LOOP
  EXECUTE format('ALTER TABLE bfhms.%I ENABLE ROW LEVEL SECURITY',t.tablename);
 END LOOP;
END $bfhms$;
REVOKE ALL ON ALL TABLES IN SCHEMA bfhms FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA bfhms FROM PUBLIC, anon, authenticated;
COMMIT;