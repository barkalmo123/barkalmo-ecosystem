create table if not exists careers_private.interviews (
 id uuid primary key default gen_random_uuid(),
 application_id uuid not null references careers_private.applications(id) on delete restrict,
 starts_at timestamptz not null,
 duration_minutes integer not null check(duration_minutes between 15 and 240),
 interview_type text not null check(interview_type in ('video','phone','onsite')),
 location_or_link text,
 candidate_message text check(candidate_message is null or length(candidate_message)<=2000),
 status text not null default 'scheduled' check(status in ('scheduled','cancelled','completed')),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists careers_interviews_application_idx on careers_private.interviews(application_id,starts_at);
alter table careers_private.interviews enable row level security;
alter table careers_private.interviews force row level security;
revoke all on careers_private.interviews from public,anon,authenticated;
grant select,insert,update on careers_private.interviews to barkalmo_backend;
create policy careers_interviews_backend_all on careers_private.interviews for all to barkalmo_backend using(true) with check(true);