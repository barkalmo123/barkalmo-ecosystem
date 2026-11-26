alter table careers_private.applications
  add column if not exists candidate_feedback text,
  add column if not exists candidate_feedback_published_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname='careers_applications_candidate_feedback_length') then
    alter table careers_private.applications add constraint careers_applications_candidate_feedback_length
      check (candidate_feedback is null or length(candidate_feedback) <= 2000);
  end if;
end $$;
create table if not exists careers_private.interview_events (
  id uuid primary key default gen_random_uuid(),
  interview_id uuid not null references careers_private.interviews(id) on delete restrict,
  event_type text not null check (event_type in ('scheduled','rescheduled','cancelled','completed')),
  previous_values jsonb,
  new_values jsonb,
  actor_id uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists careers_interview_events_interview_idx
  on careers_private.interview_events(interview_id, created_at desc);
alter table careers_private.interview_events enable row level security;
alter table careers_private.interview_events force row level security;
revoke all on careers_private.interview_events from public, anon, authenticated;
grant select, insert on careers_private.interview_events to barkalmo_backend;
drop policy if exists careers_interview_events_backend_all on careers_private.interview_events;
create policy careers_interview_events_backend_all on careers_private.interview_events
  for all to barkalmo_backend using (true) with check (true);
