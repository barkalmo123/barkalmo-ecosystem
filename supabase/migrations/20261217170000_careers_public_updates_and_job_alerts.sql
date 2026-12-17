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

alter table careers_private.notification_outbox
 alter column application_id drop not null;
alter table careers_private.notification_outbox
 drop constraint if exists notification_outbox_event_type_check;
alter table careers_private.notification_outbox
 add constraint notification_outbox_event_type_check
 check(event_type in (
  'interview_scheduled','interview_rescheduled','interview_cancelled',
  'assessment_assigned','offer_issued','offer_accepted','offer_declined',
  'application_submitted','application_stage_changed','job_alert'
 ));

alter table careers_private.public_updates enable row level security;
alter table careers_private.public_updates force row level security;
alter table careers_private.job_alert_subscriptions enable row level security;
alter table careers_private.job_alert_subscriptions force row level security;
revoke all on careers_private.public_updates from public,anon,authenticated;
revoke all on careers_private.job_alert_subscriptions from public,anon,authenticated;
grant select,insert,update,delete on careers_private.public_updates to barkalmo_backend;
grant select,insert,update,delete on careers_private.job_alert_subscriptions to barkalmo_backend;
create policy careers_public_updates_backend_all on careers_private.public_updates
 for all to barkalmo_backend using(true) with check(true);
create policy careers_job_alert_subscriptions_backend_all on careers_private.job_alert_subscriptions
 for all to barkalmo_backend using(true) with check(true);

comment on table careers_private.public_updates is 'Recruitment announcements displayed on the public Barkalmo Careers page.';
comment on table careers_private.job_alert_subscriptions is 'Opt-in public Careers vacancy alerts. Unsubscribe tokens are unguessable UUIDs.';
