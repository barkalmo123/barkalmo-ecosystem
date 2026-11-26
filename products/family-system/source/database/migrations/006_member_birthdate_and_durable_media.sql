BEGIN;
-- Every family identity record must retain the complete calendar date of birth.
ALTER TABLE bfhms.family_members
  ALTER COLUMN date_of_birth SET NOT NULL;
ALTER TABLE bfhms.family_members
  ADD COLUMN IF NOT EXISTS date_of_death DATE,
  ADD COLUMN IF NOT EXISTS profile_photo_storage_key TEXT,
  ADD COLUMN IF NOT EXISTS profile_photo_full_storage_key TEXT;
DO $bfhms$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='family_members_death_after_birth_check'
      AND conrelid='bfhms.family_members'::regclass
  ) THEN
    ALTER TABLE bfhms.family_members
      ADD CONSTRAINT family_members_death_after_birth_check
      CHECK (date_of_death IS NULL OR date_of_death >= date_of_birth);
  END IF;
END
$bfhms$;

-- Durable metadata for member uploads. Binary objects live in Supabase Storage;
-- the database retains ownership, post linkage, checksum and retention metadata.
ALTER TABLE bfhms.media_attachments
  ADD COLUMN IF NOT EXISTS post_id UUID REFERENCES bfhms.posts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS uploaded_by_user_id UUID REFERENCES bfhms.user_accounts(id),
  ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'post_attachment',
  ADD COLUMN IF NOT EXISTS original_filename TEXT,
  ADD COLUMN IF NOT EXISTS sha256 TEXT,
  ADD COLUMN IF NOT EXISTS is_full_resolution BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS retention_status TEXT NOT NULL DEFAULT 'permanent',
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS caption TEXT;
DO $bfhms$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='media_attachments_purpose_check'
      AND conrelid='bfhms.media_attachments'::regclass
  ) THEN
    ALTER TABLE bfhms.media_attachments
      ADD CONSTRAINT media_attachments_purpose_check
      CHECK (purpose IN ('profile_photo','post_attachment','member_document','family_gallery'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='media_attachments_retention_check'
      AND conrelid='bfhms.media_attachments'::regclass
  ) THEN
    ALTER TABLE bfhms.media_attachments
      ADD CONSTRAINT media_attachments_retention_check
      CHECK (retention_status IN ('permanent','archived','deleted'));
  END IF;
END
$bfhms$;
CREATE INDEX IF NOT EXISTS idx_media_attachments_owner_created
  ON bfhms.media_attachments(owner_member_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_attachments_post
  ON bfhms.media_attachments(post_id) WHERE post_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_attachments_storage_key
  ON bfhms.media_attachments(storage_key);

-- Secretary requests for members to supply a full-resolution profile photograph.
CREATE TABLE IF NOT EXISTS bfhms.member_media_requests (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 member_id UUID NOT NULL REFERENCES bfhms.family_members(id),
 requested_by_user_id UUID NOT NULL REFERENCES bfhms.user_accounts(id),
 purpose TEXT NOT NULL DEFAULT 'full_resolution_profile_photo',
 reason TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'requested'
   CHECK (status IN ('requested','fulfilled','cancelled')),
 fulfilled_by_user_id UUID REFERENCES bfhms.user_accounts(id),
 fulfilled_media_id UUID REFERENCES bfhms.media_attachments(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 fulfilled_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_member_media_requests_member
 ON bfhms.member_media_requests(member_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_member_media_requests_requester
 ON bfhms.member_media_requests(requested_by_user_id,created_at DESC);

INSERT INTO bfhms.role_permissions(role,permission,granted)
VALUES ('secretary','members.media.full.read',true),
       ('secretary','members.media.requests.manage',true)
ON CONFLICT(role,permission) DO UPDATE SET granted=true,updated_at=now();

ALTER TABLE bfhms.member_media_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bfhms.member_media_requests FROM PUBLIC,anon,authenticated;
REVOKE ALL ON bfhms.media_attachments FROM PUBLIC,anon,authenticated;
COMMIT;