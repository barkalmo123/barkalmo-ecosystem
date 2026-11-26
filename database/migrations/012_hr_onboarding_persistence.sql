-- HR onboarding persistence. Apply only to the dedicated Barkalmo HR database.
-- Careers candidate data remains in Careers; this store retains only verified handoff references.
create table if not exists hr_private.onboarding_cases (
  id uuid primary key,
  handoff_id text not null unique,
  application_id text not null,
  offer_id text not null,
  candidate_id text not null,
  position_id text not null,
  department_id uuid not null references hr_private.departments(id),
  status text not null check (status in ('awaiting_hr_approval','onboarding','completed','cancelled')),
  employee_id uuid unique references hr_private.employees(id),
  tasks jsonb not null default '[]'::jsonb check (jsonb_typeof(tasks)='array'),
  account_provisioning jsonb not null default '{"status":"not_requested"}'::jsonb,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  approved_by uuid,
  approved_at timestamptz
);
create index if not exists hr_onboarding_status_created_idx
  on hr_private.onboarding_cases(status,created_at desc,id);

create table if not exists hr_private.onboarding_documents (
  id uuid primary key,
  onboarding_id uuid not null references hr_private.onboarding_cases(id),
  file_id text not null,
  document_type text not null,
  visibility text not null check (visibility='restricted_hr'),
  uploaded_by uuid not null,
  uploaded_at timestamptz not null,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists hr_onboarding_documents_case_idx
  on hr_private.onboarding_documents(onboarding_id,uploaded_at desc);

create table if not exists hr_private.onboarding_equipment (
  id uuid primary key,
  onboarding_id uuid not null references hr_private.onboarding_cases(id),
  employee_id uuid not null references hr_private.employees(id),
  asset_id text not null,
  condition_at_handover text not null,
  serial_number text,
  handed_over_by uuid not null,
  handed_over_at timestamptz not null,
  employee_acknowledgement_reference text,
  status text not null check (status in ('allocated','returned')),
  condition_at_return text,
  returned_by uuid,
  returned_at timestamptz,
  return_reason text,
  created_at timestamptz not null default now(),
  unique(onboarding_id,asset_id)
);
create index if not exists hr_onboarding_equipment_employee_idx
  on hr_private.onboarding_equipment(employee_id,status,handed_over_at desc);

alter table hr_private.onboarding_cases enable row level security;
alter table hr_private.onboarding_documents enable row level security;
alter table hr_private.onboarding_equipment enable row level security;

drop policy if exists hr_app_onboarding_cases_all on hr_private.onboarding_cases;
create policy hr_app_onboarding_cases_all on hr_private.onboarding_cases
  for all to barkalmo_hr_app using (true) with check (true);
drop policy if exists hr_app_onboarding_documents_all on hr_private.onboarding_documents;
create policy hr_app_onboarding_documents_all on hr_private.onboarding_documents
  for all to barkalmo_hr_app using (true) with check (true);
drop policy if exists hr_app_onboarding_equipment_all on hr_private.onboarding_equipment;
create policy hr_app_onboarding_equipment_all on hr_private.onboarding_equipment
  for all to barkalmo_hr_app using (true) with check (true);

revoke all on hr_private.onboarding_cases,hr_private.onboarding_documents,hr_private.onboarding_equipment from public;
