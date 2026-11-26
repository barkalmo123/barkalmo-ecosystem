BEGIN;
CREATE TABLE IF NOT EXISTS bfhms.contribution_campaigns (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 5 AND 160),
 description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 20 AND 8000),
 target_amount NUMERIC(14,2) NOT NULL CHECK (target_amount > 0),
 currency CHAR(3) NOT NULL DEFAULT 'KES' CHECK (currency='KES'),
 scope TEXT NOT NULL DEFAULT 'family' CHECK (scope IN ('family','branch')),
 branch_id UUID REFERENCES bfhms.family_branches(id),
 requested_by_member_id UUID NOT NULL REFERENCES bfhms.family_members(id),
 requested_by_user_id UUID NOT NULL REFERENCES bfhms.user_accounts(id),
 status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','approved','declined','closed')),
 review_notes TEXT,
 approved_by_user_id UUID REFERENCES bfhms.user_accounts(id),
 approved_at TIMESTAMPTZ,
 starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 ends_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK ((scope='family' AND branch_id IS NULL) OR (scope='branch' AND branch_id IS NOT NULL)),
 CHECK (ends_at IS NULL OR ends_at > starts_at)
);
ALTER TABLE bfhms.donations
 ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES bfhms.contribution_campaigns(id);
CREATE INDEX IF NOT EXISTS idx_contribution_campaigns_status_created
 ON bfhms.contribution_campaigns(status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contribution_campaigns_branch
 ON bfhms.contribution_campaigns(branch_id,status);
CREATE INDEX IF NOT EXISTS idx_donations_campaign_status
 ON bfhms.donations(campaign_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_member_status
 ON bfhms.donations(donor_member_id,status,created_at DESC);
INSERT INTO bfhms.role_permissions(role,permission,granted)
VALUES ('secretary','contributions.campaigns.manage',true),
       ('finance','contributions.campaigns.manage',true)
ON CONFLICT(role,permission) DO UPDATE SET granted=true,updated_at=now();
ALTER TABLE bfhms.contribution_campaigns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bfhms.contribution_campaigns FROM PUBLIC,anon,authenticated;
COMMIT;
