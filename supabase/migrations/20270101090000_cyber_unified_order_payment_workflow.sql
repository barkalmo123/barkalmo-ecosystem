-- Unified Hybrid Cyber order lifecycle: configurable intake, assignment, staged charges and locked deliverables.
-- This migration is intentionally additive. It does not set prices or claim official portal requirements.

alter table cyber_private.service_requests
  add column if not exists intake_answers jsonb not null default '{}'::jsonb;
alter table cyber_private.service_requests
  add constraint cyber_service_requests_intake_answers_object
  check (jsonb_typeof(intake_answers) = 'object');

alter table cyber_private.service_options
  add column if not exists questionnaire_schema jsonb not null default '[]'::jsonb,
  add column if not exists start_payment_required boolean not null default true,
  add column if not exists unlock_payment_required boolean not null default false,
  add column if not exists official_service boolean not null default false,
  add column if not exists official_portal_url text;

alter table cyber_private.service_options
  add constraint cyber_service_options_questionnaire_array
  check (jsonb_typeof(questionnaire_schema) = 'array');

-- Explicit charge stages prevent a service-start payment from being confused with a
-- later deliverable release payment.
create table if not exists cyber_private.service_request_charges (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references cyber_private.service_requests(id) on delete restrict,
  charge_stage text not null check (charge_stage in ('service_start','deliverable_unlock','official_fee')),
  charge_sequence integer not null default 1 check (charge_sequence > 0),
  description text not null check (length(description) between 2 and 240),
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'awaiting_payment' check (status in ('awaiting_payment','paid','failed','refunded','waived')),
  payment_reference text unique,
  provider_transaction_id text,
  created_by text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(request_id, charge_stage, charge_sequence)
);
create index if not exists cyber_request_charges_request_idx
  on cyber_private.service_request_charges(request_id, created_at desc);

-- Assignment is explicit and auditable; assignment records are retained when handlers change.
create table if not exists cyber_private.service_request_assignments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references cyber_private.service_requests(id) on delete restrict,
  assigned_operator_id text not null,
  assigned_by text not null,
  assignment_note text check (assignment_note is null or length(assignment_note) <= 1000),
  active boolean not null default true,
  assigned_at timestamptz not null default now(),
  released_at timestamptz
);
create unique index if not exists cyber_one_active_assignment_per_request
  on cyber_private.service_request_assignments(request_id) where active;
create index if not exists cyber_assignment_operator_idx
  on cyber_private.service_request_assignments(assigned_operator_id, active, assigned_at desc);

-- Customer-uploaded material: metadata only. Bytes remain in a private storage bucket.
create table if not exists cyber_private.service_request_uploads (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references cyber_private.service_requests(id) on delete restrict,
  uploaded_by text,
  storage_key text not null unique check (storage_key like 'requests/%'),
  original_file_name text not null check (length(original_file_name) between 1 and 180),
  mime_type text not null check (length(mime_type) <= 160),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 15728640),
  scan_status text not null default 'pending' check (scan_status in ('pending','clean','infected','rejected','error')),
  created_at timestamptz not null default now()
);
create index if not exists cyber_request_uploads_request_idx
  on cyber_private.service_request_uploads(request_id, created_at);

-- A deliverable is private until its applicable unlock charge is paid or explicitly waived.
create table if not exists cyber_private.service_request_deliverables (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references cyber_private.service_requests(id) on delete restrict,
  deliverable_type text not null check (deliverable_type in ('document','certificate','report','result','application_proof','other')),
  title text not null check (length(title) between 2 and 160),
  description text not null default '' check (length(description) <= 1000),
  storage_key text check (storage_key is null or storage_key like 'requests/%'),
  external_reference text check (external_reference is null or length(external_reference) <= 180),
  unlock_required boolean not null default true,
  unlock_amount numeric(12,2) check (unlock_amount is null or unlock_amount >= 0),
  unlock_currency text not null default 'KES' check (unlock_currency ~ '^[A-Z]{3}$'),
  unlock_status text not null default 'locked' check (unlock_status in ('locked','awaiting_payment','unlocked','not_required')),
  created_by text not null,
  created_at timestamptz not null default now(),
  unlocked_at timestamptz,
  check (storage_key is not null or external_reference is not null)
);
create index if not exists cyber_deliverables_request_idx
  on cyber_private.service_request_deliverables(request_id, created_at desc);

-- Enforce handler assignment before work begins. The backend remains responsible for
-- validating that the assigned account has the Cyber operations capability.
create or replace function cyber_private.enforce_request_assignment_before_work()
returns trigger language plpgsql set search_path = pg_catalog, cyber_private as $$
begin
  if new.status in ('in_progress','ready_for_review','completed')
     and nullif(btrim(new.assigned_operator_id), '') is null then
    raise exception 'A Cyber operator must be assigned before work can begin or be released'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists cyber_request_assignment_before_work on cyber_private.service_requests;
create trigger cyber_request_assignment_before_work
before insert or update of status, assigned_operator_id on cyber_private.service_requests
for each row execute function cyber_private.enforce_request_assignment_before_work();

-- Private schema is accessible only through the trusted backend.
alter table cyber_private.service_request_charges enable row level security;
alter table cyber_private.service_request_charges force row level security;
alter table cyber_private.service_request_assignments enable row level security;
alter table cyber_private.service_request_assignments force row level security;
alter table cyber_private.service_request_uploads enable row level security;
alter table cyber_private.service_request_uploads force row level security;
alter table cyber_private.service_request_deliverables enable row level security;
alter table cyber_private.service_request_deliverables force row level security;
revoke all on cyber_private.service_request_charges, cyber_private.service_request_assignments,
  cyber_private.service_request_uploads, cyber_private.service_request_deliverables
  from public, anon, authenticated;
grant select, insert, update on cyber_private.service_request_charges,
  cyber_private.service_request_assignments, cyber_private.service_request_uploads,
  cyber_private.service_request_deliverables to barkalmo_backend;
create policy cyber_request_charges_backend on cyber_private.service_request_charges
  for all to barkalmo_backend using (true) with check (true);
create policy cyber_request_assignments_backend on cyber_private.service_request_assignments
  for all to barkalmo_backend using (true) with check (true);
create policy cyber_request_uploads_backend on cyber_private.service_request_uploads
  for all to barkalmo_backend using (true) with check (true);
create policy cyber_request_deliverables_backend on cyber_private.service_request_deliverables
  for all to barkalmo_backend using (true) with check (true);
grant update on cyber_private.service_options to barkalmo_backend;

comment on table cyber_private.service_request_charges is
  'Separate service-start, deliverable-unlock and official-fee charges. Payment stages are never interchangeable.';
comment on table cyber_private.service_request_deliverables is
  'Private customer outputs and official submission evidence; never expose storage keys before unlock.';
comment on table cyber_private.service_request_uploads is
  'Private customer upload metadata; uploaded bytes are stored in a private bucket and must pass scanning.';
