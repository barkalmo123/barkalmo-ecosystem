create table if not exists careers_private.application_stage_history (
 id uuid primary key default gen_random_uuid(),
 application_id uuid not null references careers_private.applications(id) on delete restrict,
 previous_stage text not null,
 next_stage text not null check(next_stage in ('screening','shortlisted','interview','assessment','reference_check','offer_pending','offered','hired','rejected')),
 actor_id uuid not null,
 internal_note text check(internal_note is null or length(internal_note)<=2000),
 created_at timestamptz not null default now()
);
create index if not exists careers_application_stage_history_idx on careers_private.application_stage_history(application_id,created_at desc);
alter table careers_private.application_stage_history enable row level security;
alter table careers_private.application_stage_history force row level security;
revoke all on careers_private.application_stage_history from public,anon,authenticated;
grant select,insert on careers_private.application_stage_history to barkalmo_backend;
create policy careers_application_stage_history_backend_all on careers_private.application_stage_history for all to barkalmo_backend using(true) with check(true);
