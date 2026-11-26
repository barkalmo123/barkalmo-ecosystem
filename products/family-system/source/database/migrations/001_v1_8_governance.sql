-- BFHMS v1.8 additive migration. Safe to run more than once.
BEGIN;
ALTER TABLE user_accounts DROP CONSTRAINT IF EXISTS user_accounts_role_check;
ALTER TABLE user_accounts ADD CONSTRAINT user_accounts_role_check CHECK (role IN (
 'member','patron','secretary','finance','organizing','disciplinary','welfare',
 'system_admin','integrity_coordinator','integrity_assessor'
));
CREATE TABLE IF NOT EXISTS leadership_nominations (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 position_id UUID NOT NULL REFERENCES leadership_positions(id),
 member_id UUID NOT NULL REFERENCES family_members(id),
 branch_id UUID REFERENCES family_branches(id),
 nominated_by UUID REFERENCES user_accounts(id),
 statement TEXT,
 status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','screening','shortlisted','approved','rejected','withdrawn')),
 reviewed_by UUID REFERENCES user_accounts(id),
 review_notes TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS integrity_assessments (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 nomination_id UUID NOT NULL REFERENCES leadership_nominations(id),
 assessor_user_id UUID NOT NULL REFERENCES user_accounts(id),
 eligibility_result TEXT NOT NULL CHECK(eligibility_result IN ('pass','fail','pending')),
 integrity_result TEXT NOT NULL CHECK(integrity_result IN ('pass','concern','pending')),
 service_result TEXT NOT NULL CHECK(service_result IN ('pass','concern','pending')),
 capability_result TEXT NOT NULL CHECK(capability_result IN ('pass','concern','pending')),
 reasons TEXT NOT NULL,
 conflict_declared BOOLEAN NOT NULL DEFAULT false,
 recusal_reason TEXT,
 submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(nomination_id,assessor_user_id)
);
CREATE TABLE IF NOT EXISTS integrity_recommendations (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 nomination_id UUID NOT NULL UNIQUE REFERENCES leadership_nominations(id),
 coordinator_user_id UUID NOT NULL REFERENCES user_accounts(id),
 recommendation TEXT NOT NULL CHECK(recommendation IN ('recommend','return_for_review','do_not_recommend')),
 rationale TEXT NOT NULL,
 submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS governance_decisions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 nomination_id UUID NOT NULL REFERENCES leadership_nominations(id),
 decided_by UUID NOT NULL REFERENCES user_accounts(id),
 decision TEXT NOT NULL CHECK(decision IN ('approve','return','reject')),
 resolution_reference TEXT,
 rationale TEXT NOT NULL,
 decided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS family_relationships (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 member_id UUID NOT NULL REFERENCES family_members(id),
 related_member_id UUID NOT NULL REFERENCES family_members(id),
 relationship_type TEXT NOT NULL,
 verified BOOLEAN NOT NULL DEFAULT false,
 verified_by UUID REFERENCES user_accounts(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK(member_id <> related_member_id),
 UNIQUE(member_id,related_member_id,relationship_type)
);
CREATE TABLE IF NOT EXISTS event_attendance (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 event_id UUID NOT NULL REFERENCES family_events(id),
 member_id UUID NOT NULL REFERENCES family_members(id),
 attendance_status TEXT NOT NULL DEFAULT 'invited' CHECK(attendance_status IN ('invited','attending','attended','declined','absent')),
 recorded_by UUID REFERENCES user_accounts(id),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(event_id,member_id)
);
CREATE TABLE IF NOT EXISTS financial_approvals (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 transaction_id UUID NOT NULL REFERENCES financial_transactions(id),
 approver_user_id UUID NOT NULL REFERENCES user_accounts(id),
 decision TEXT NOT NULL CHECK(decision IN ('approved','rejected','returned')),
 notes TEXT,
 decided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_nominations_status ON leadership_nominations(status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assessments_nomination ON integrity_assessments(nomination_id);
CREATE INDEX IF NOT EXISTS idx_family_relationship_member ON family_relationships(member_id);
CREATE INDEX IF NOT EXISTS idx_attendance_event ON event_attendance(event_id);
COMMIT;
