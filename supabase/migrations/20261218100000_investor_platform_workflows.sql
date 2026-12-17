-- First-party Investor Platform workflows. Independent of the legacy Money Market schema.
-- This migration creates records only; it does not activate investment execution,
-- custody, provider payments, or public fundraising.

create schema if not exists investor_platform_private;
revoke all on schema investor_platform_private from public, anon, authenticated, service_role;
grant usage on schema investor_platform_private to barkalmo_backend;

create table if not exists investor_platform_private.investor_profiles (
  account_id text primary key references identity_private.accounts(id) on delete restrict,
  profile_status text not null default 'active' check (profile_status in ('active','restricted','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists investor_platform_private.issuer_organizations (
  id uuid primary key default gen_random_uuid(),
  owner_account_id text not null references identity_private.accounts(id) on delete restrict,
  legal_name text not null check (length(trim(legal_name)) between 2 and 180),
  registration_country char(2) not null default 'KE' check (registration_country ~ '^[A-Z]{2}$'),
  registration_number text,
  organization_type text not null default 'company' check (organization_type in ('company','partnership','cooperative','nonprofit','other')),
  verification_status text not null default 'pending' check (verification_status in ('pending','in_review','verified','rejected','suspended')),
  description text not null default '',
  contact_email text,
  contact_phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id, owner_account_id)
);
create index if not exists investor_platform_issuers_owner_idx on investor_platform_private.issuer_organizations(owner_account_id, created_at desc);

create table if not exists investor_platform_private.opportunities (
  id uuid primary key default gen_random_uuid(),
  issuer_id uuid not null references investor_platform_private.issuer_organizations(id) on delete restrict,
  created_by_account_id text not null references identity_private.accounts(id) on delete restrict,
  title text not null check (length(trim(title)) between 5 and 180),
  summary text not null check (length(trim(summary)) between 20 and 5000),
  opportunity_type text not null check (opportunity_type in ('equity','debt','fund','project','business-partnership','other')),
  country_code char(2) not null default 'KE' check (country_code ~ '^[A-Z]{2}$'),
  currency char(3) not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  risk_level text not null check (risk_level in ('low','moderate','high','very-high','not-assessed')),
  risk_disclosure text not null check (length(trim(risk_disclosure)) between 20 and 5000),
  eligibility_summary text not null default '',
  status text not null default 'draft' check (status in ('draft','submitted','under_review','approved','published','suspended','closed','rejected')),
  reviewed_by_account_id text references identity_private.accounts(id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  closes_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status not in ('approved','published','suspended','closed') or (reviewed_by_account_id is not null and reviewed_at is not null))
);
create index if not exists investor_platform_opportunities_public_idx on investor_platform_private.opportunities(status, published_at desc) where status='published';
create index if not exists investor_platform_opportunities_issuer_idx on investor_platform_private.opportunities(issuer_id, created_at desc);

create table if not exists investor_platform_private.opportunity_documents (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references investor_platform_private.opportunities(id) on delete restrict,
  uploaded_by_account_id text not null references identity_private.accounts(id) on delete restrict,
  document_kind text not null check (document_kind in ('issuer-registration','ownership','financial-statement','risk-disclosure','offering-document','other')),
  display_name text not null check (length(trim(display_name)) between 1 and 180),
  storage_key text not null unique check (storage_key !~ '(^/|\.\.|://)'),
  content_type text not null,
  byte_size bigint not null check (byte_size between 1 and 52428800),
  visibility text not null default 'restricted' check (visibility in ('restricted','approved-investors','public-summary')),
  created_at timestamptz not null default now()
);
create index if not exists investor_platform_opportunity_documents_idx on investor_platform_private.opportunity_documents(opportunity_id, created_at desc);

create table if not exists investor_platform_private.opportunity_applications (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references investor_platform_private.opportunities(id) on delete restrict,
  applicant_account_id text not null references identity_private.accounts(id) on delete restrict,
  applicant_note text not null default '' check (length(applicant_note) <= 4000),
  eligibility_confirmed boolean not null default false,
  disclosure_acknowledged_at timestamptz,
  status text not null default 'submitted' check (status in ('submitted','under_review','information_requested','accepted_for_discussion','declined','withdrawn')),
  reviewed_by_account_id text references identity_private.accounts(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(opportunity_id, applicant_account_id),
  check (status not in ('under_review','information_requested','accepted_for_discussion','declined') or (reviewed_by_account_id is not null and reviewed_at is not null))
);
create index if not exists investor_platform_applications_account_idx on investor_platform_private.opportunity_applications(applicant_account_id, created_at desc);
create index if not exists investor_platform_applications_review_idx on investor_platform_private.opportunity_applications(status, created_at);

create table if not exists investor_platform_private.due_diligence_reviews (
  id uuid primary key default gen_random_uuid(),
  issuer_id uuid references investor_platform_private.issuer_organizations(id) on delete restrict,
  opportunity_id uuid references investor_platform_private.opportunities(id) on delete restrict,
  reviewer_account_id text not null references identity_private.accounts(id) on delete restrict,
  review_status text not null check (review_status in ('pending','in_review','passed','failed','follow_up_required')),
  findings jsonb not null default '{}'::jsonb check (jsonb_typeof(findings)='object'),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (issuer_id is not null or opportunity_id is not null)
);
create index if not exists investor_platform_due_diligence_issuer_idx on investor_platform_private.due_diligence_reviews(issuer_id, created_at desc);
create index if not exists investor_platform_due_diligence_opportunity_idx on investor_platform_private.due_diligence_reviews(opportunity_id, created_at desc);

create table if not exists investor_platform_private.investor_platform_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_account_id text references identity_private.accounts(id) on delete set null,
  event_type text not null check (length(trim(event_type)) between 2 and 100),
  entity_type text not null check (entity_type in ('issuer','opportunity','application','document','due-diligence')),
  entity_id uuid,
  request_id text,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata)='object'),
  created_at timestamptz not null default now()
);
create index if not exists investor_platform_investor_audit_created_idx on investor_platform_private.investor_platform_audit_events(created_at desc);
create index if not exists investor_platform_investor_audit_entity_idx on investor_platform_private.investor_platform_audit_events(entity_type, entity_id, created_at desc);

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname='investor_platform_private'
    and tablename in ('investor_profiles','issuer_organizations','opportunities','opportunity_documents','opportunity_applications','due_diligence_reviews','investor_platform_audit_events')
  loop
    execute format('alter table investor_platform_private.%I enable row level security',t.tablename);
    execute format('alter table investor_platform_private.%I force row level security',t.tablename);
    execute format('revoke all on investor_platform_private.%I from public, anon, authenticated, service_role',t.tablename);
    execute format('grant select, insert, update, delete on investor_platform_private.%I to barkalmo_backend',t.tablename);
    execute format('drop policy if exists barkalmo_backend_access on investor_platform_private.%I',t.tablename);
    execute format('create policy barkalmo_backend_access on investor_platform_private.%I for all to barkalmo_backend using (true) with check (true)',t.tablename);
  end loop;
end $$;
