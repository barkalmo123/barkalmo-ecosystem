create schema if not exists careers_private;

create table if not exists careers_private.candidate_profiles (
 account_id uuid primary key,
 profile jsonb not null default '{}'::jsonb check (jsonb_typeof(profile)='object' and pg_column_size(profile)<=65536),
 version integer not null default 1 check (version>0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists careers_private.vacancies (
 id uuid primary key default gen_random_uuid(),
 title text not null check (length(title) between 2 and 160),
 department text,
 employment_type text,
 location text,
 description text not null default '',
 requirements jsonb not null default '{}'::jsonb check (jsonb_typeof(requirements)='object'),
 status text not null default 'draft' check (status in ('draft','published','closed','archived')),
 closing_at timestamptz,
 created_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (status<>'published' or (closing_at is null or closing_at>created_at))
);
create index if not exists careers_vacancies_public_idx on careers_private.vacancies(status,closing_at,created_at desc);
create table if not exists careers_private.applications (
 id uuid primary key default gen_random_uuid(),
 vacancy_id uuid not null references careers_private.vacancies(id) on delete restrict,
 applicant_id uuid not null,
 profile_snapshot jsonb not null check (jsonb_typeof(profile_snapshot)='object'),
 answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers)='object' and pg_column_size(answers)<=32768),
 stage text not null default 'submitted' check (stage in ('submitted','screening','shortlisted','interview','assessment','reference_check','offer_pending','offered','hired','rejected','withdrawn')),
 version integer not null default 1 check (version>0),
 submitted_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(vacancy_id,applicant_id)
);
create index if not exists careers_applications_applicant_idx on careers_private.applications(applicant_id,submitted_at desc);
create index if not exists careers_applications_vacancy_idx on careers_private.applications(vacancy_id,stage,submitted_at desc);

alter table careers_private.candidate_profiles enable row level security;
alter table careers_private.vacancies enable row level security;
alter table careers_private.applications enable row level security;
revoke all on schema careers_private from public,anon,authenticated;
revoke all on all tables in schema careers_private from public,anon,authenticated;
grant usage on schema careers_private to barkalmo_backend;
grant select,insert,update on careers_private.candidate_profiles to barkalmo_backend;
grant select,insert,update on careers_private.vacancies to barkalmo_backend;
grant select,insert,update on careers_private.applications to barkalmo_backend;
create policy careers_profiles_backend_all on careers_private.candidate_profiles for all to barkalmo_backend using(true) with check(true);
create policy careers_vacancies_backend_all on careers_private.vacancies for all to barkalmo_backend using(true) with check(true);
create policy careers_applications_backend_all on careers_private.applications for all to barkalmo_backend using(true) with check(true);

comment on schema careers_private is 'Central Ecosystem Careers data. Candidate profile, vacancies and applications. HR receives only approved hire handoffs through its dedicated adapter.';
