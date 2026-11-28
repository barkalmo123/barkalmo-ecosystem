-- LMS School multi-tenant foundation.
-- Apply to the dedicated LMS Supabase project before enabling the tenant API.
-- All school-owned rows carry school_id; service access is mediated by server-side membership checks.
create extension if not exists pgcrypto;

create table if not exists public.schools (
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
  management_agreement_reference text, activated_by uuid, activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.school_memberships (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('owner','school_admin','principal','bursar','registrar','teacher','learner','parent','auditor')),
  status text not null default 'active' check (status in ('invited','active','suspended')),
  permissions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (school_id,user_id)
);
create index if not exists school_memberships_user_idx on public.school_memberships(user_id,status);

create table if not exists public.school_academic_years (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  name text not null, starts_on date, ends_on date, is_current boolean not null default false,
  created_at timestamptz not null default now(), unique(school_id,name)
);
create table if not exists public.school_terms (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid references public.school_academic_years(id) on delete set null,
  name text not null, starts_on date, ends_on date, created_at timestamptz not null default now()
);
create table if not exists public.school_classes (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  name text not null, level text, stream text, capacity integer check(capacity is null or capacity>=0),
  class_teacher_id uuid, active boolean not null default true, created_at timestamptz not null default now(),
  unique(school_id,name,stream)
);
create table if not exists public.school_subjects (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  code text, name text not null, level text, category text, active boolean not null default true,
  created_at timestamptz not null default now(), unique(school_id,name,level)
);
create table if not exists public.school_fee_structures (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  name text not null, class_id uuid references public.school_classes(id) on delete set null,
  academic_year_id uuid references public.school_academic_years(id) on delete set null,
  term_id uuid references public.school_terms(id) on delete set null,
  currency text not null default 'KES', amount numeric(14,2) not null check(amount>=0),
  due_on date, active boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.school_students (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  admission_number text not null, first_name text not null, last_name text not null, other_names text,
  date_of_birth date, gender text, class_id uuid references public.school_classes(id) on delete set null,
  guardian_name text, guardian_email text, guardian_phone text, status text not null default 'active',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(school_id,admission_number)
);
create table if not exists public.school_staff (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid, staff_number text, first_name text not null, last_name text not null,
  email text, phone text, job_title text, department text, status text not null default 'active',
  created_at timestamptz not null default now(), unique(school_id,staff_number)
);
create table if not exists public.school_attendance (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.school_students(id) on delete cascade,
  class_id uuid references public.school_classes(id) on delete set null, attendance_date date not null,
  status text not null check(status in ('present','absent','late','excused')), notes text, marked_by uuid,
  created_at timestamptz not null default now(), unique(school_id,student_id,attendance_date)
);
create table if not exists public.school_assessments (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  title text not null, subject_id uuid references public.school_subjects(id) on delete set null,
  class_id uuid references public.school_classes(id) on delete set null, assessment_type text,
  max_score numeric(10,2) not null default 100 check(max_score>0), due_on date, created_by uuid,
  created_at timestamptz not null default now()
);
create table if not exists public.school_results (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  assessment_id uuid not null references public.school_assessments(id) on delete cascade,
  student_id uuid not null references public.school_students(id) on delete cascade,
  score numeric(10,2) not null check(score>=0), feedback text, entered_by uuid, created_at timestamptz not null default now(),
  unique(school_id,assessment_id,student_id)
);
create table if not exists public.school_invoices (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.school_students(id) on delete cascade,
  fee_structure_id uuid references public.school_fee_structures(id) on delete set null,
  invoice_number text not null, amount numeric(14,2) not null check(amount>=0),
  balance numeric(14,2) not null check(balance>=0), currency text not null default 'KES',
  due_on date, status text not null default 'unpaid', created_at timestamptz not null default now(),
  unique(school_id,invoice_number)
);
create table if not exists public.school_payment_records (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  invoice_id uuid references public.school_invoices(id) on delete set null,
  student_id uuid references public.school_students(id) on delete set null,
  amount numeric(14,2) not null check(amount>0), currency text not null default 'KES',
  method text, reference text, status text not null default 'pending', paid_at timestamptz,
  created_at timestamptz not null default now(), unique(school_id,reference)
);
create table if not exists public.school_payment_methods (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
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
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id,method_code,account_reference)
);
create index if not exists schools_ecosystem_account_idx on public.schools(ecosystem_account_id);
create table if not exists public.ecosystem_account_entitlements (
  account_id text not null,
  product_id text not null default 'lms-school' check (product_id = 'lms-school'),
  plan_id text,
  status text not null check (status in ('pending','active','past_due','grace','suspended','cancelled','expired')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  grace_ends_at timestamptz,
  source_version bigint not null default 1,
  synced_at timestamptz not null default now(),
  primary key (account_id,product_id)
);

create or replace function public.sync_lms_account_entitlement(
  p_account_id text,p_plan_id text,p_status text,p_current_period_start timestamptz,
  p_current_period_end timestamptz,p_grace_ends_at timestamptz,p_source_version bigint
) returns setof public.ecosystem_account_entitlements
language sql security definer set search_path=public
as $
  insert into public.ecosystem_account_entitlements(
    account_id,product_id,plan_id,status,current_period_start,current_period_end,grace_ends_at,source_version,synced_at
  ) values (
    p_account_id,'lms-school',p_plan_id,p_status,p_current_period_start,p_current_period_end,p_grace_ends_at,p_source_version,now()
  )
  on conflict(account_id,product_id) do update set
    plan_id=excluded.plan_id,status=excluded.status,current_period_start=excluded.current_period_start,
    current_period_end=excluded.current_period_end,grace_ends_at=excluded.grace_ends_at,
    source_version=excluded.source_version,synced_at=now()
  where public.ecosystem_account_entitlements.source_version < excluded.source_version
  returning *;
$;
revoke all on function public.sync_lms_account_entitlement(text,text,text,timestamptz,timestamptz,timestamptz,bigint) from public,anon,authenticated;
grant execute on function public.sync_lms_account_entitlement(text,text,text,timestamptz,timestamptz,timestamptz,bigint) to service_role;

create table if not exists public.school_audit_events (
  id uuid primary key default gen_random_uuid(), school_id uuid references public.schools(id) on delete cascade,
  actor_user_id uuid, action text not null, resource text not null, resource_id uuid,
  details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists school_audit_events_school_created_idx on public.school_audit_events(school_id,created_at desc);

-- Client-side/anon access is intentionally denied. The LMS server uses its service key
-- and enforces membership, role, entitlement and school_id on every tenant operation.
do $$ declare t text; begin
 foreach t in array array['schools','school_memberships','ecosystem_account_entitlements','school_payment_methods','school_academic_years','school_terms','school_classes','school_subjects','school_fee_structures','school_students','school_staff','school_attendance','school_assessments','school_results','school_invoices','school_payment_records','school_audit_events'] loop
  execute format('alter table public.%I enable row level security',t);
 end loop;
end $$;


),
  instructions text,
  enabled boolean not null default true,
  public_config jsonb not null default '{}'::jsonb,
  credentials_ciphertext text,
  credentials_iv text,
  credentials_tag text,
  credentials_key_version smallint,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id,method_code)
);
create index if not exists schools_ecosystem_account_idx on public.schools(ecosystem_account_id);
create table if not exists public.ecosystem_account_entitlements (
  account_id text not null,
  product_id text not null default 'lms-school' check (product_id = 'lms-school'),
  plan_id text,
  status text not null check (status in ('pending','active','past_due','grace','suspended','cancelled','expired')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  grace_ends_at timestamptz,
  source_version bigint not null default 1,
  synced_at timestamptz not null default now(),
  primary key (account_id,product_id)
);
create table if not exists public.school_audit_events (
  id uuid primary key default gen_random_uuid(), school_id uuid references public.schools(id) on delete cascade,
  actor_user_id uuid, action text not null, resource text not null, resource_id uuid,
  details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists school_audit_events_school_created_idx on public.school_audit_events(school_id,created_at desc);

-- Client-side/anon access is intentionally denied. The LMS server uses its service key
-- and enforces membership, role, entitlement and school_id on every tenant operation.
do $$ declare t text; begin
 foreach t in array array['schools','school_memberships','ecosystem_account_entitlements','school_payment_methods','school_academic_years','school_terms','school_classes','school_subjects','school_fee_structures','school_students','school_staff','school_attendance','school_assessments','school_results','school_invoices','school_payment_records','school_audit_events'] loop
  execute format('alter table public.%I enable row level security',t);
 end loop;
end $$;


),
  instructions text,
  enabled boolean not null default true,
  public_config jsonb not null default '{}'::jsonb,
  credentials_ciphertext text,
  credentials_iv text,
  credentials_tag text,
  credentials_key_version smallint,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id,method_code,account_reference)
);
create index if not exists schools_ecosystem_account_idx on public.schools(ecosystem_account_id);
create table if not exists public.ecosystem_account_entitlements (
  account_id text not null,
  product_id text not null default 'lms-school' check (product_id = 'lms-school'),
  plan_id text,
  status text not null check (status in ('pending','active','past_due','grace','suspended','cancelled','expired')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  grace_ends_at timestamptz,
  source_version bigint not null default 1,
  synced_at timestamptz not null default now(),
  primary key (account_id,product_id)
);

create or replace function public.sync_lms_account_entitlement(
  p_account_id text,p_plan_id text,p_status text,p_current_period_start timestamptz,
  p_current_period_end timestamptz,p_grace_ends_at timestamptz,p_source_version bigint
) returns setof public.ecosystem_account_entitlements
language sql security definer set search_path=public
as $
  insert into public.ecosystem_account_entitlements(
    account_id,product_id,plan_id,status,current_period_start,current_period_end,grace_ends_at,source_version,synced_at
  ) values (
    p_account_id,'lms-school',p_plan_id,p_status,p_current_period_start,p_current_period_end,p_grace_ends_at,p_source_version,now()
  )
  on conflict(account_id,product_id) do update set
    plan_id=excluded.plan_id,status=excluded.status,current_period_start=excluded.current_period_start,
    current_period_end=excluded.current_period_end,grace_ends_at=excluded.grace_ends_at,
    source_version=excluded.source_version,synced_at=now()
  where public.ecosystem_account_entitlements.source_version < excluded.source_version
  returning *;
$;
revoke all on function public.sync_lms_account_entitlement(text,text,text,timestamptz,timestamptz,timestamptz,bigint) from public,anon,authenticated;
grant execute on function public.sync_lms_account_entitlement(text,text,text,timestamptz,timestamptz,timestamptz,bigint) to service_role;

create table if not exists public.school_audit_events (
  id uuid primary key default gen_random_uuid(), school_id uuid references public.schools(id) on delete cascade,
  actor_user_id uuid, action text not null, resource text not null, resource_id uuid,
  details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists school_audit_events_school_created_idx on public.school_audit_events(school_id,created_at desc);

-- Client-side/anon access is intentionally denied. The LMS server uses its service key
-- and enforces membership, role, entitlement and school_id on every tenant operation.
do $$ declare t text; begin
 foreach t in array array['schools','school_memberships','ecosystem_account_entitlements','school_payment_methods','school_academic_years','school_terms','school_classes','school_subjects','school_fee_structures','school_students','school_staff','school_attendance','school_assessments','school_results','school_invoices','school_payment_records','school_audit_events'] loop
  execute format('alter table public.%I enable row level security',t);
 end loop;
end $$;


),
  instructions text,
  enabled boolean not null default true,
  public_config jsonb not null default '{}'::jsonb,
  credentials_ciphertext text,
  credentials_iv text,
  credentials_tag text,
  credentials_key_version smallint,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id,method_code)
);
create index if not exists schools_ecosystem_account_idx on public.schools(ecosystem_account_id);
create table if not exists public.ecosystem_account_entitlements (
  account_id text not null,
  product_id text not null default 'lms-school' check (product_id = 'lms-school'),
  plan_id text,
  status text not null check (status in ('pending','active','past_due','grace','suspended','cancelled','expired')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  grace_ends_at timestamptz,
  source_version bigint not null default 1,
  synced_at timestamptz not null default now(),
  primary key (account_id,product_id)
);
create table if not exists public.school_audit_events (
  id uuid primary key default gen_random_uuid(), school_id uuid references public.schools(id) on delete cascade,
  actor_user_id uuid, action text not null, resource text not null, resource_id uuid,
  details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists school_audit_events_school_created_idx on public.school_audit_events(school_id,created_at desc);

-- Client-side/anon access is intentionally denied. The LMS server uses its service key
-- and enforces membership, role, entitlement and school_id on every tenant operation.
do $$ declare t text; begin
 foreach t in array array['schools','school_memberships','ecosystem_account_entitlements','school_payment_methods','school_academic_years','school_terms','school_classes','school_subjects','school_fee_structures','school_students','school_staff','school_attendance','school_assessments','school_results','school_invoices','school_payment_records','school_audit_events'] loop
  execute format('alter table public.%I enable row level security',t);
 end loop;
end $$;


