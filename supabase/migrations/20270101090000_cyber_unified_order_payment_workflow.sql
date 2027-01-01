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


-- Stage-specific provider payments and admin-configurable fulfilment controls.
alter table cyber_private.service_options
  add column if not exists official_service boolean not null default false,
  add column if not exists official_portal_url text,
  add column if not exists start_payment_required boolean not null default true,
  add column if not exists unlock_payment_required boolean not null default false;
alter table cyber_private.service_payments
  add column if not exists charge_id uuid references cyber_private.service_request_charges(id) on delete restrict;
create index if not exists cyber_service_payments_charge_idx
  on cyber_private.service_payments(charge_id) where charge_id is not null;

do $$ begin
  if not exists(select 1 from pg_constraint where conname='cyber_service_requests_intake_answers_object') then
    alter table cyber_private.service_requests add constraint cyber_service_requests_intake_answers_object check (jsonb_typeof(intake_answers)='object');
  end if;
  if not exists(select 1 from pg_constraint where conname='cyber_service_options_questionnaire_array') then
    alter table cyber_private.service_options add constraint cyber_service_options_questionnaire_array check (jsonb_typeof(questionnaire_schema)='array');
  end if;
end $$;

-- Generic intake applies to every Cyber service area; official workflows get their own
-- additional questions and verified first-party portal destinations.
update cyber_private.service_options
set questionnaire_schema='[
 {"key":"service_goal","label":"What exactly should be completed?","type":"textarea","required":true,"placeholder":"Describe the result you need."},
 {"key":"applicant_type","label":"Applicant / customer type","type":"select","required":true,"options":["Individual","Business / organisation","Parent or guardian","Employer / authorised representative"]},
 {"key":"deadline","label":"When do you need this completed?","type":"date","required":false},
 {"key":"output_preference","label":"Preferred result","type":"select","required":true,"options":["PDF document","Digital certificate / confirmation","Completed online application","Report / analysis","Advice / assistance","Other"]}
]'::jsonb
where questionnaire_schema='[]'::jsonb;

update cyber_private.service_options
set official_service=true,official_portal_url='https://itax.kra.go.ke/',start_payment_required=true,
    customer_instructions='Barkalmo service charges are quoted separately from any KRA statutory tax, penalty or filing amount. Prepare your KRA PIN and the records relevant to the selected tax service. You must personally complete any password, OTP, declaration or final confirmation step. Never send passwords or OTPs to Barkalmo.',
    required_documents=case
      when option_key in ('kra','kra-pin-registration','kra-business-pin') then '["National ID or business registration details as applicable","Active email address and phone number","KRA PIN if already registered","Business registration details for entity applications"]'::jsonb
      when option_key in ('kra-nil-returns') then '["KRA PIN","Relevant tax obligation and return period","Records supporting nil income for the period"]'::jsonb
      when option_key in ('kra-employment-returns') then '["KRA PIN","P9 or employment income details","Withholding tax certificates where applicable"]'::jsonb
      when option_key in ('kra-business-returns','kra-turnover-tax','kra-monthly-rental-income') then '["KRA PIN","Relevant tax period","Income, sales, expense or rental records applicable to the selected return"]'::jsonb
      when option_key='kra-tax-compliance-certificate' then '["KRA PIN","Tax filing and payment status information","Any relevant KRA notices"]'::jsonb
      else required_documents end
where service_key='online-applications' and (option_key like 'kra%' or option_key='etims-invoice-setup');

update cyber_private.service_options
set official_service=true,official_portal_url='https://afyayangu.go.ke/',start_payment_required=true,
    customer_instructions='Prepare your National ID or other accepted identity details and a phone number you control. SHA may require you to verify using an OTP or complete steps yourself. Barkalmo staff will guide you but will not collect your password, PIN or OTP. Official eligibility and document requirements are determined by SHA.',
    required_documents=case
      when option_key='sha-dependants' then '["Member identity details","Each dependant’s identity and relationship details as requested by SHA","Supporting documents required by the current SHA portal"]'::jsonb
      when option_key='sha-details-correction' then '["Member identity details","Correct details to be updated","Supporting evidence for the requested correction"]'::jsonb
      else '["National ID or accepted identity document details","Phone number registered to the applicant","Email address if requested by the official portal"]'::jsonb end,
    questionnaire_schema='[
      {"key":"sha_member_status","label":"Are you already registered with SHA?","type":"select","required":true,"options":["Not registered","Registered","Not sure"]},
      {"key":"sha_request_type","label":"What SHA help do you need?","type":"select","required":true,"options":["New registration","Check / retrieve membership details","Add or update dependant","Correct personal details","Contribution / premium guidance","Other"]},
      {"key":"sha_applicant_id","label":"Applicant ID number (enter only if necessary for this request)","type":"text","required":false},
      {"key":"sha_customer_confirmation","label":"Can you personally receive and enter any verification code?","type":"select","required":true,"options":["Yes","No - contact me to arrange assisted verification"]}
    ]'::jsonb
where service_key='online-applications' and option_key like 'sha-%';

update cyber_private.service_options
set official_service=true,official_portal_url='https://selfservice.nssf.or.ke/member-self-service/',start_payment_required=true,
    customer_instructions='NSSF services may require an online pre-registration, printed application notification and in-person certification at an NSSF branch, depending on the selected service. Prepare the relevant identity and membership information. Customer must personally enter credentials and verification codes. Any statutory NSSF payment is separate and should be paid through NSSF official channels.',
    required_documents=case
      when option_key='nssf-statement' then '["NSSF membership number if known","Identity details requested by NSSF","Access to the registered email or phone for official verification"]'::jsonb
      else '["National ID details","NSSF membership number if already registered","Active phone number and email address","Employer details if applicable"]'::jsonb end,
    questionnaire_schema='[
      {"key":"nssf_member_status","label":"NSSF membership status","type":"select","required":true,"options":["New member","Existing member","Employer","Not sure"]},
      {"key":"nssf_task","label":"What NSSF service is required?","type":"select","required":true,"options":["Member registration","Member self-service activation","Contribution statement","Employer registration","Update / recover account details","Other"]},
      {"key":"nssf_member_number","label":"NSSF membership number (if known)","type":"text","required":false},
      {"key":"nssf_customer_step","label":"Can you complete any OTP, password or branch verification yourself?","type":"select","required":true,"options":["Yes","I need guidance"]}
    ]'::jsonb
where service_key='online-applications' and option_key like 'nssf-%';

-- Do not charge statutory fees through Barkalmo unless the administrator has explicitly
-- configured a separate approved payment flow. These URLs point to official services.
update cyber_private.service_options
set official_service=true,official_portal_url='https://selfservice.nssf.or.ke/member-self-service/'
where service_key='online-applications' and option_key in ('nssf-registration','nssf-statement');
update cyber_private.service_options
set official_service=true,official_portal_url='https://itax.kra.go.ke/'
where service_key='online-applications' and option_key like 'kra-%';

alter table cyber_private.service_request_charges add column if not exists deliverable_id uuid references cyber_private.service_request_deliverables(id) on delete restrict;

-- Customer evidence is stored in a private quarantine bucket; signed uploads are short-lived.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('cyber-customer-uploads','cyber-customer-uploads',false,15728640,
 array['application/pdf','image/jpeg','image/png','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv','text/plain'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

grant delete on cyber_private.service_request_uploads to barkalmo_backend;
