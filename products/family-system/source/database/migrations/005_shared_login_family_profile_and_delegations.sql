BEGIN;
-- Extend account roles for the integrity offices already supported by the platform.
ALTER TABLE user_accounts DROP CONSTRAINT IF EXISTS user_accounts_role_check;
ALTER TABLE user_accounts ADD CONSTRAINT user_accounts_role_check CHECK(role IN ('member','patron','secretary','finance','organizing','disciplinary','welfare','integrity_coordinator','integrity_assessor','system_admin'));

-- Central family identity and shared institutional profile.
CREATE TABLE IF NOT EXISTS general_family_profile (
 id SMALLINT PRIMARY KEY DEFAULT 1 CHECK(id=1),
 family_name TEXT NOT NULL DEFAULT 'Barkalmo Family',
 family_motto TEXT,
 family_history TEXT,
 founding_date DATE,
 country TEXT DEFAULT 'Kenya',
 county TEXT,
 headquarters TEXT,
 official_email TEXT,
 official_phone TEXT,
 constitution_summary TEXT,
 central_leader_member_id UUID REFERENCES family_members(id),
 updated_by UUID REFERENCES user_accounts(id),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO general_family_profile(id) VALUES(1) ON CONFLICT(id) DO NOTHING;

-- Enrich each branch with its own identity and elected branch leader.
ALTER TABLE family_branches ADD COLUMN IF NOT EXISTS branch_code TEXT;
ALTER TABLE family_branches ADD COLUMN IF NOT EXISTS region TEXT;
ALTER TABLE family_branches ADD COLUMN IF NOT EXISTS location TEXT;
ALTER TABLE family_branches ADD COLUMN IF NOT EXISTS leader_member_id UUID REFERENCES family_members(id);
ALTER TABLE family_branches ADD COLUMN IF NOT EXISTS contact_email TEXT;
ALTER TABLE family_branches ADD COLUMN IF NOT EXISTS contact_phone TEXT;
ALTER TABLE family_branches ADD COLUMN IF NOT EXISTS established_on DATE;
ALTER TABLE family_branches ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Track official-to-assistant delegation without allowing an official to create an administrator.
CREATE TABLE IF NOT EXISTS official_delegations (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 delegator_user_id UUID NOT NULL REFERENCES user_accounts(id),
 delegate_user_id UUID NOT NULL REFERENCES user_accounts(id),
 office_role TEXT NOT NULL,
 branch_id UUID REFERENCES family_branches(id),
 notes TEXT,
 active BOOLEAN NOT NULL DEFAULT true,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(delegator_user_id,delegate_user_id,office_role),
 CHECK(delegator_user_id<>delegate_user_id),
 CHECK(office_role<>'system_admin')
);
CREATE INDEX IF NOT EXISTS idx_official_delegations_delegate ON official_delegations(delegate_user_id,active);
CREATE INDEX IF NOT EXISTS idx_official_delegations_branch ON official_delegations(branch_id);

-- General family profile is visible to all central officials, not just governance staff.
INSERT INTO role_permissions(role,permission,granted) VALUES
('patron','governance.read',true),('secretary','governance.read',true),('finance','governance.read',true),
('organizing','governance.read',true),('disciplinary','governance.read',true),('welfare','governance.read',true),
('integrity_coordinator','governance.read',true),('integrity_assessor','governance.read',true)
ON CONFLICT(role,permission) DO UPDATE SET granted=true,updated_at=now();

ALTER TABLE general_family_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE official_delegations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON general_family_profile,official_delegations FROM PUBLIC,anon,authenticated;
COMMIT;
