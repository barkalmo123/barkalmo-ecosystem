-- Central Careers public updates and job alerts.
-- This migration is reviewed in source control and is not auto-applied by the application.
create table if not exists careers_private.public_updates (
 id uuid primary key default gen_random_uuid(),
 title text not null check (length(trim(title)) between 3 and 160),
 body text not null check (length(trim(body)) between 3 and 5000),
 published boolean not null default false,
 created_by text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists careers_public_updates_visible_idx
 on careers_private.public_updates(published,created_at desc);

create table if not exists careers_private.job_alert_subscriptions (
 id uuid primary key default gen_random_uuid(),
 email text not null check (length(email) between 5 and 320),
 department text,
 unsubscribe_token uuid not null default gen_random_uuid() unique,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index if not exists careers_job_alert_subscriptions_unique_idx
 on careers_private.job_alert_subscriptions(lower(email),coalesce(lower(department),''));
create index if not exists careers_job_alert_subscriptions_active_idx
 on careers_private.job_alert_subscriptions(active,department);

alter table careers_private.notification_outbox alter column application_id drop not null;
alter table careers_private.notification_outbox drop constraint if exists notification_outbox_event_type_check;
alter table careers_private.notification_outbox add constraint notification_outbox_event_type_check
 check(event_type in ('interview_scheduled','interview_rescheduled','interview_cancelled','assessment_assigned','offer_issued','offer_accepted','offer_declined','application_submitted','application_stage_changed','job_alert','candidate_message','recruiter_message'));
alter table careers_private.notification_outbox drop constraint if exists notification_outbox_workspace_path_check;
alter table careers_private.notification_outbox add constraint notification_outbox_workspace_path_check
 check(workspace_path in ('/candidate-workspace.html','/careers/recruiter/','/digital/careers/'));

alter table careers_private.public_updates enable row level security;
alter table careers_private.public_updates force row level security;
alter table careers_private.job_alert_subscriptions enable row level security;
alter table careers_private.job_alert_subscriptions force row level security;
revoke all on careers_private.public_updates from public,anon,authenticated;
revoke all on careers_private.job_alert_subscriptions from public,anon,authenticated;
grant select,insert,update,delete on careers_private.public_updates to barkalmo_backend;
grant select,insert,update,delete on careers_private.job_alert_subscriptions to barkalmo_backend;
create policy careers_public_updates_backend_all on careers_private.public_updates for all to barkalmo_backend using(true) with check(true);
create policy careers_job_alert_subscriptions_backend_all on careers_private.job_alert_subscriptions for all to barkalmo_backend using(true) with check(true);

comment on table careers_private.public_updates is 'Recruitment announcements displayed on the public Barkalmo Careers page.';
comment on table careers_private.job_alert_subscriptions is 'Opt-in public Careers vacancy alerts. Unsubscribe tokens are unguessable UUIDs.';

create table if not exists careers_private.messages (
 id uuid primary key default gen_random_uuid(),
 thread_id uuid not null default gen_random_uuid(),
 candidate_account_id text not null,
 sender_account_id text not null,
 sender_role text not null check(sender_role in ('candidate','recruiter')),
 application_id uuid references careers_private.applications(id) on delete set null,
 subject text not null check(length(trim(subject)) between 3 and 160),
 body text not null check(length(trim(body)) between 3 and 5000),
 read_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists careers_messages_candidate_created_idx
 on careers_private.messages(candidate_account_id,created_at desc);
create index if not exists careers_messages_thread_created_idx
 on careers_private.messages(thread_id,created_at asc);
create index if not exists careers_messages_unread_idx
 on careers_private.messages(sender_role,read_at,created_at desc);

alter table careers_private.messages enable row level security;
alter table careers_private.messages force row level security;
revoke all on careers_private.messages from public,anon,authenticated;
grant select,insert,update,delete on careers_private.messages to barkalmo_backend;
create policy careers_messages_backend_all on careers_private.messages
 for all to barkalmo_backend using(true) with check(true);
comment on table careers_private.messages is 'Central candidate and recruitment-team message threads for Barkalmo Careers.';

create table if not exists careers_private.application_review_votes (
 id uuid primary key default gen_random_uuid(),
 application_id uuid not null references careers_private.applications(id) on delete cascade,
 reviewer_account_id text not null,
 vote text not null check(vote in ('support','against','abstain')),
 note text not null default '' check(length(note)<=2000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(application_id,reviewer_account_id)
);
create index if not exists careers_application_review_votes_application_idx
 on careers_private.application_review_votes(application_id,updated_at desc);
create index if not exists careers_application_review_votes_reviewer_idx
 on careers_private.application_review_votes(reviewer_account_id,updated_at desc);
alter table careers_private.application_review_votes enable row level security;
alter table careers_private.application_review_votes force row level security;
revoke all on careers_private.application_review_votes from public,anon,authenticated;
grant select,insert,update,delete on careers_private.application_review_votes to barkalmo_backend;
create policy careers_application_review_votes_backend_all on careers_private.application_review_votes
 for all to barkalmo_backend using(true) with check(true);
comment on table careers_private.application_review_votes is 'Auditable recruiter panel votes for Careers applications; one current vote per reviewer and application.';
