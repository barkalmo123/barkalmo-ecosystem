-- LMS School isolated schema foundation for the central Barkalmo Ecosystem Supabase project.
-- Additive only: does not touch legacy public tables, the legacy LMS database, or the separate HR database.
create schema if not exists lms_school_private;

create table if not exists lms_school_private.schools (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  legal_name text,
  registration_number text,
  school_type text not null default 'other',
  curriculum text not null default 'Kenya CBC',
  county text,
  town text,
  address text,
  phone text,
  email text not null,
  website text,
  owner_email text not null,
  ecosystem_account_id text,
  account_linked_at timestamptz,
  account_linked_by text,
  status text not null default 'pending' check (status in ('pending','active','suspended','rejected')),
  management_agreement_reference text,
  activated_by text,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists schools_ecosystem_account_idx on lms_school_private.schools(ecosystem_account_id);

create table if not exists lms_school_private.school_memberships (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  user_id text not null references identity_private.accounts(id) on delete cascade,
  role text not null check (role in ('owner','school_admin','principal','bursar','registrar','teacher','learner','parent','auditor')),
  status text not null default 'active' check (status in ('invited','active','suspended')),
  permissions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (school_id,user_id)
);
create index if not exists school_memberships_user_idx on lms_school_private.school_memberships(user_id,status);

create table if not exists lms_school_private.school_academic_years (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  name text not null,
  starts_on date,
  ends_on date,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  unique(school_id,name)
);
create table if not exists lms_school_private.school_terms (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  academic_year_id uuid references lms_school_private.school_academic_years(id) on delete set null,
  name text not null,
  starts_on date,
  ends_on date,
  created_at timestamptz not null default now()
);
create table if not exists lms_school_private.school_classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  name text not null,
  level text,
  stream text,
  capacity integer check(capacity is null or capacity>=0),
  class_teacher_id text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(school_id,name,stream)
);
create table if not exists lms_school_private.school_subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  code text,
  name text not null,
  level text,
  category text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(school_id,name,level)
);
create table if not exists lms_school_private.school_fee_structures (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  name text not null,
  class_id uuid references lms_school_private.school_classes(id) on delete set null,
  academic_year_id uuid references lms_school_private.school_academic_years(id) on delete set null,
  term_id uuid references lms_school_private.school_terms(id) on delete set null,
  currency text not null default 'KES',
  amount numeric(14,2) not null check(amount>=0),
  due_on date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists lms_school_private.school_students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  admission_number text not null,
  first_name text not null,
  last_name text not null,
  other_names text,
  date_of_birth date,
  gender text,
  class_id uuid references lms_school_private.school_classes(id) on delete set null,
  guardian_name text,
  guardian_email text,
  guardian_phone text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(school_id,admission_number)
);
create table if not exists lms_school_private.school_staff (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  user_id text,
  staff_number text,
  first_name text not null,
  last_name text not null,
  email text,
  phone text,
  job_title text,
  department text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  unique(school_id,staff_number)
);
create table if not exists lms_school_private.school_attendance (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  student_id uuid not null references lms_school_private.school_students(id) on delete cascade,
  class_id uuid references lms_school_private.school_classes(id) on delete set null,
  attendance_date date not null,
  status text not null check(status in ('present','absent','late','excused')),
  notes text,
  marked_by text,
  created_at timestamptz not null default now(),
  unique(school_id,student_id,attendance_date)
);
create table if not exists lms_school_private.school_assessments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  title text not null,
  subject_id uuid references lms_school_private.school_subjects(id) on delete set null,
  class_id uuid references lms_school_private.school_classes(id) on delete set null,
  assessment_type text,
  max_score numeric(10,2) not null default 100 check(max_score>0),
  due_on date,
  created_by text,
  created_at timestamptz not null default now()
);
create table if not exists lms_school_private.school_results (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  assessment_id uuid not null references lms_school_private.school_assessments(id) on delete cascade,
  student_id uuid not null references lms_school_private.school_students(id) on delete cascade,
  score numeric(10,2) not null check(score>=0),
  feedback text,
  entered_by text,
  created_at timestamptz not null default now(),
  unique(school_id,assessment_id,student_id)
);
create table if not exists lms_school_private.school_invoices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  student_id uuid not null references lms_school_private.school_students(id) on delete cascade,
  fee_structure_id uuid references lms_school_private.school_fee_structures(id) on delete set null,
  invoice_number text not null,
  amount numeric(14,2) not null check(amount>=0),
  balance numeric(14,2) not null check(balance>=0),
  currency text not null default 'KES',
  due_on date,
  status text not null default 'unpaid',
  created_at timestamptz not null default now(),
  unique(school_id,invoice_number)
);
create table if not exists lms_school_private.school_payment_records (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  invoice_id uuid references lms_school_private.school_invoices(id) on delete set null,
  student_id uuid references lms_school_private.school_students(id) on delete set null,
  amount numeric(14,2) not null check(amount>0),
  currency text not null default 'KES',
  method text,
  reference text,
  status text not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique(school_id,reference)
);

-- Each school owns its collection methods. Provider secrets are encrypted by the LMS server.
create table if not exists lms_school_private.school_payment_methods (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  method_code text not null check (method_code in ('mpesa_paybill','mpesa_till','bank_transfer','cash','cheque','online_provider','other')),
  display_name text not null,
  account_name text,
  account_reference text not null default '',
  currency text not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  instructions text,
  enabled boolean not null default true,
  public_config jsonb not null default '{}'::jsonb,
  credentials_ciphertext text,
  credentials_iv text,
  credentials_tag text,
  credentials_key_version smallint,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id,method_code,account_reference)
);

create table if not exists lms_school_private.school_audit_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references lms_school_private.schools(id) on delete cascade,
  actor_user_id text,
  action text not null,
  resource text not null,
  resource_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists school_audit_events_school_created_idx on lms_school_private.school_audit_events(school_id,created_at desc);

-- Client/anon access is denied; the LMS server enforces school membership and tenant filters.
do $$ declare t text; begin
  foreach t in array array[
    'schools','school_memberships','school_academic_years','school_terms','school_classes','school_subjects',
    'school_fee_structures','school_students','school_staff','school_attendance','school_assessments',
    'school_results','school_invoices','school_payment_records','school_payment_methods','school_audit_events'
  ] loop
    execute format('alter table lms_school_private.%I enable row level security',t);
  end loop;
end $$;

-- Tenant-specific payment processing in the same isolated schema.
alter table lms_school_private.school_payment_records
  add column if not exists payment_method_id uuid references lms_school_private.school_payment_methods(id) on delete set null,
  add column if not exists provider_reference text,
  add column if not exists provider_metadata jsonb not null default '{}'::jsonb,
  add column if not exists verified_at timestamptz;

create unique index if not exists school_payment_records_school_reference_uq
  on lms_school_private.school_payment_records(school_id, reference) where reference is not null;
create unique index if not exists school_payment_records_provider_reference_uq
  on lms_school_private.school_payment_records(provider_reference) where provider_reference is not null;
create index if not exists school_payment_records_school_invoice_idx
  on lms_school_private.school_payment_records(school_id, invoice_id, created_at desc);
create index if not exists school_payment_methods_enabled_idx
  on lms_school_private.school_payment_methods(school_id, enabled);

create or replace function lms_school_private.confirm_school_payment(
  p_school_id uuid, p_payment_id uuid, p_provider_reference text,
  p_provider_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = lms_school_private as $$
declare payment_row lms_school_private.school_payment_records%rowtype;
        invoice_row lms_school_private.school_invoices%rowtype;
begin
  select * into payment_row from lms_school_private.school_payment_records
   where id=p_payment_id and school_id=p_school_id for update;
  if not found then raise exception 'Payment record not found for this school'; end if;
  if payment_row.status='paid' then
    return jsonb_build_object('ok',true,'already_confirmed',true,'payment_id',payment_row.id);
  end if;
  if payment_row.status<>'pending' then raise exception 'Payment is not pending'; end if;
  if payment_row.invoice_id is null then raise exception 'Payment is not linked to an invoice'; end if;
  select * into invoice_row from lms_school_private.school_invoices
   where id=payment_row.invoice_id and school_id=p_school_id for update;
  if not found then raise exception 'Invoice does not belong to this school'; end if;
  if payment_row.amount<=0 or payment_row.amount>invoice_row.balance then
    raise exception 'Payment amount is invalid or exceeds the invoice balance';
  end if;
  update lms_school_private.school_invoices set balance=greatest(0,balance-payment_row.amount),
    status=case when balance-payment_row.amount<=0 then 'paid' else 'partial' end
   where id=invoice_row.id and school_id=p_school_id;
  update lms_school_private.school_payment_records set status='paid',
    provider_reference=coalesce(p_provider_reference,provider_reference),
    provider_metadata=coalesce(p_provider_metadata,'{}'::jsonb),verified_at=now(),paid_at=now()
   where id=payment_row.id and school_id=p_school_id;
  return jsonb_build_object('ok',true,'already_confirmed',false,'payment_id',payment_row.id,
    'invoice_id',invoice_row.id,'balance',greatest(0,invoice_row.balance-payment_row.amount));
end; $$;
revoke all on function lms_school_private.confirm_school_payment(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function lms_school_private.confirm_school_payment(uuid,uuid,text,jsonb) to service_role;

-- Expiring, read-only preview credentials; never grants write access.
-- Time-limited, read-only LMS preview sessions for pending institutions.
create table if not exists lms_school_private.school_preview_sessions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  enabled_by text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);
create index if not exists school_preview_sessions_school_idx
  on lms_school_private.school_preview_sessions(school_id, created_at desc);
create index if not exists school_preview_sessions_expiry_idx
  on lms_school_private.school_preview_sessions(expires_at) where revoked_at is null;

create table if not exists lms_school_private.school_preview_credentials (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references lms_school_private.school_preview_sessions(id) on delete cascade,
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  role text not null check (role in ('school_admin','principal','teacher','bursar','registrar','learner','parent','auditor')),
  username text not null unique,
  password_hash text not null check (password_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  unique(session_id, role)
);
create index if not exists school_preview_credentials_school_idx
  on lms_school_private.school_preview_credentials(school_id, username);

alter table lms_school_private.school_preview_sessions enable row level security;
alter table lms_school_private.school_preview_credentials enable row level security;
revoke all on lms_school_private.school_preview_sessions from anon, authenticated;
revoke all on lms_school_private.school_preview_credentials from anon, authenticated;
grant all on lms_school_private.school_preview_sessions to service_role;
grant all on lms_school_private.school_preview_credentials to service_role;

-- Central service-role API only. Browser roles cannot query school records directly.
revoke all on schema lms_school_private from public, anon, authenticated;
grant usage on schema lms_school_private to service_role;
grant all privileges on all tables in schema lms_school_private to service_role;
grant all privileges on all sequences in schema lms_school_private to service_role;
alter default privileges in schema lms_school_private grant all on tables to service_role;
alter default privileges in schema lms_school_private grant all on sequences to service_role;
revoke all on all tables in schema lms_school_private from anon, authenticated;
