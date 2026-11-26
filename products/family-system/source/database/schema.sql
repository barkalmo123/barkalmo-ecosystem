CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS family_branches (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL UNIQUE, description TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS family_members (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), member_number TEXT UNIQUE, first_name TEXT NOT NULL,last_name TEXT NOT NULL,preferred_name TEXT,
 gender TEXT NOT NULL DEFAULT 'undisclosed' CHECK(gender IN ('female','male','other','undisclosed')),
 date_of_birth DATE,profile_photo_url TEXT,public_bio TEXT,private_email TEXT,private_phone TEXT,verified_email TEXT,verified_phone TEXT,
 branch_id UUID REFERENCES family_branches(id),generation_number INT NOT NULL DEFAULT 1,parent_member_id UUID REFERENCES family_members(id),
 household_label TEXT,leadership_badge TEXT,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','suspended','deceased','archived')),
 public_profile_consent BOOLEAN NOT NULL DEFAULT false,photo_public_consent BOOLEAN NOT NULL DEFAULT false,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS user_accounts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),member_id UUID NOT NULL UNIQUE REFERENCES family_members(id),
 role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','patron','secretary','finance','organizing','disciplinary','welfare','system_admin')),
 is_active BOOLEAN NOT NULL DEFAULT true,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS leadership_positions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),title TEXT NOT NULL,department TEXT,sort_order INT NOT NULL DEFAULT 100,active BOOLEAN NOT NULL DEFAULT true,UNIQUE(title,department));
CREATE TABLE IF NOT EXISTS leadership_terms (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),position_id UUID NOT NULL REFERENCES leadership_positions(id),member_id UUID NOT NULL REFERENCES family_members(id),
 office_level TEXT NOT NULL CHECK(office_level IN ('central','branch')),branch_id UUID REFERENCES family_branches(id),term_start DATE NOT NULL,term_end DATE,
 status TEXT NOT NULL DEFAULT 'current' CHECK(status IN ('current','acting','former')),public_visible BOOLEAN NOT NULL DEFAULT false,consent_public BOOLEAN NOT NULL DEFAULT false,
 transferred_by_member_id UUID REFERENCES family_members(id),predecessor_term_id UUID REFERENCES leadership_terms(id),successor_term_id UUID REFERENCES leadership_terms(id),
 created_by UUID REFERENCES user_accounts(id),created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS leadership_departures (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),term_id UUID NOT NULL UNIQUE REFERENCES leadership_terms(id),
 reason TEXT NOT NULL CHECK(reason IN ('retired','deceased','resigned','forfeited','impeached','term_expired','other')),
 transfer_date DATE NOT NULL,transferred_by_member_id UUID REFERENCES family_members(id),successor_member_id UUID REFERENCES family_members(id),
 public_summary TEXT,resolution_reference TEXT,confidential_notes TEXT,recorded_by UUID REFERENCES user_accounts(id),created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS leadership_badges (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),member_id UUID NOT NULL REFERENCES family_members(id),badge_code TEXT NOT NULL,badge_label TEXT NOT NULL,verified BOOLEAN NOT NULL DEFAULT false,issued_by UUID REFERENCES user_accounts(id),issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),expires_at DATE);
CREATE TABLE IF NOT EXISTS leader_profiles (member_id UUID PRIMARY KEY REFERENCES family_members(id),education TEXT,profession TEXT,career_history TEXT,qualifications TEXT,awards TEXT,leadership_statement TEXT,public_profile_consent BOOLEAN DEFAULT false,updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS leader_contact_requests (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),leader_term_id UUID NOT NULL REFERENCES leadership_terms(id),sender_name TEXT NOT NULL,sender_email TEXT,sender_phone TEXT,message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'new',created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS internal_messages (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),sender_user_id UUID NOT NULL REFERENCES user_accounts(id),recipient_member_id UUID NOT NULL REFERENCES family_members(id),subject TEXT,body TEXT NOT NULL,read_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS achievements (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),member_id UUID NOT NULL REFERENCES family_members(id),category TEXT NOT NULL,title TEXT NOT NULL,description TEXT,visibility TEXT NOT NULL DEFAULT 'family',moderation_status TEXT NOT NULL DEFAULT 'pending',approved_by UUID REFERENCES user_accounts(id),created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS posts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),member_id UUID REFERENCES family_members(id),title TEXT,body TEXT NOT NULL,visibility TEXT NOT NULL DEFAULT 'family',status TEXT NOT NULL DEFAULT 'pending',created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS media_attachments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),owner_member_id UUID REFERENCES family_members(id),storage_key TEXT NOT NULL,mime_type TEXT NOT NULL,byte_size BIGINT NOT NULL,visibility TEXT NOT NULL DEFAULT 'private',created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS donations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),donor_member_id UUID REFERENCES family_members(id),donor_name TEXT,anonymous BOOLEAN NOT NULL DEFAULT false,category TEXT NOT NULL,amount NUMERIC(14,2) NOT NULL CHECK(amount>0),currency CHAR(3) NOT NULL DEFAULT 'KES',payment_method TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',provider_reference TEXT,receipt_number TEXT UNIQUE,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS financial_transactions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),transaction_type TEXT NOT NULL,category TEXT NOT NULL,amount NUMERIC(14,2) NOT NULL,currency CHAR(3) NOT NULL DEFAULT 'KES',description TEXT,approval_status TEXT NOT NULL DEFAULT 'pending',recorded_by UUID REFERENCES user_accounts(id),created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS welfare_requests (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),member_id UUID REFERENCES family_members(id),category TEXT NOT NULL,description TEXT NOT NULL,requested_amount NUMERIC(14,2),confidential BOOLEAN NOT NULL DEFAULT true,status TEXT NOT NULL DEFAULT 'submitted',assigned_to UUID REFERENCES user_accounts(id),created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS disciplinary_cases (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),case_reference TEXT UNIQUE NOT NULL,complainant_member_id UUID REFERENCES family_members(id),respondent_member_id UUID REFERENCES family_members(id),allegation_summary TEXT NOT NULL,confidential_evidence JSONB NOT NULL DEFAULT '[]',status TEXT NOT NULL DEFAULT 'received',case_officer UUID REFERENCES user_accounts(id),decision TEXT,appeal_status TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS family_events (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),title TEXT NOT NULL,description TEXT,start_at TIMESTAMPTZ NOT NULL,end_at TIMESTAMPTZ,venue TEXT,visibility TEXT NOT NULL DEFAULT 'members',created_by UUID REFERENCES user_accounts(id),created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS meeting_minutes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),meeting_date DATE NOT NULL,title TEXT NOT NULL,minutes TEXT NOT NULL,resolutions JSONB NOT NULL DEFAULT '[]',visibility TEXT NOT NULL DEFAULT 'members',created_by UUID REFERENCES user_accounts(id),created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS announcements (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),title TEXT NOT NULL,body TEXT NOT NULL,visibility TEXT NOT NULL DEFAULT 'members',status TEXT NOT NULL DEFAULT 'draft',created_by UUID REFERENCES user_accounts(id),created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS annual_archives (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),archive_year INT NOT NULL UNIQUE,manifest JSONB NOT NULL DEFAULT '{}',record_count INT NOT NULL DEFAULT 0,integrity_hash TEXT,archived_at TIMESTAMPTZ NOT NULL DEFAULT now(),archived_by UUID REFERENCES user_accounts(id));
CREATE TABLE IF NOT EXISTS audit_logs (id BIGSERIAL PRIMARY KEY,actor_user_id UUID REFERENCES user_accounts(id),action TEXT NOT NULL,entity_type TEXT NOT NULL,entity_id UUID,details JSONB NOT NULL DEFAULT '{}',created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS website_pages (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),slug TEXT NOT NULL UNIQUE,title TEXT NOT NULL,body TEXT NOT NULL DEFAULT '',visibility TEXT NOT NULL DEFAULT 'public',sort_order INT NOT NULL DEFAULT 100,published BOOLEAN NOT NULL DEFAULT false,updated_by UUID REFERENCES user_accounts(id),updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS system_notifications (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),member_id UUID REFERENCES family_members(id),title TEXT NOT NULL,body TEXT NOT NULL,read_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS backup_records (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),storage_location TEXT NOT NULL,backup_type TEXT NOT NULL,status TEXT NOT NULL,checksum TEXT,verified_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_members_birth ON family_members(date_of_birth);
CREATE INDEX IF NOT EXISTS idx_leadership_status ON leadership_terms(status,office_level);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_messages_recipient ON internal_messages(recipient_member_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_created ON donations(created_at DESC);
INSERT INTO leadership_positions(title,department,sort_order) VALUES
('Family Patron','governance',1),('Family Chairperson','governance',2),('Secretary','secretariat',3),('Treasurer','finance',4),
('Education & Welfare Representative','welfare',5),('Heritage & Genealogy Custodian','heritage',6),('Organizing Lead','organizing',7),
('Disciplinary Lead','disciplinary',8),('Branch Patron','governance',20),('Branch Secretary','secretariat',21),('Branch Treasurer','finance',22)
ON CONFLICT(title,department) DO NOTHING;

-- Paystack is the sole online payment gateway. Amounts are stored in KES and
-- in the smallest currency unit sent to Paystack for exact verification.
CREATE TABLE IF NOT EXISTS payments (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 member_id UUID NOT NULL REFERENCES family_members(id),
 donation_id UUID REFERENCES donations(id),
 category TEXT NOT NULL,
 payment_method TEXT NOT NULL DEFAULT 'checkout' CHECK(payment_method IN ('checkout','mpesa_stk')),
 amount_kes NUMERIC(14,2) NOT NULL CHECK(amount_kes > 0),
 amount_subunit BIGINT NOT NULL CHECK(amount_subunit > 0),
 currency CHAR(3) NOT NULL DEFAULT 'KES' CHECK(currency='KES'),
 provider TEXT NOT NULL DEFAULT 'paystack' CHECK(provider='paystack'),
 provider_reference TEXT NOT NULL UNIQUE,
 provider_transaction_id TEXT,
 customer_email TEXT NOT NULL,
 authorization_url TEXT,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','failed','abandoned','reversed')),
 paid_at TIMESTAMPTZ,
 provider_payload JSONB NOT NULL DEFAULT '{}',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'checkout';
CREATE INDEX IF NOT EXISTS idx_payments_member_created ON payments(member_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
