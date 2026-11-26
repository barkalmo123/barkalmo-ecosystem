create table if not exists careers_private.notification_outbox (
 id uuid primary key default gen_random_uuid(),
 event_key text not null unique check(length(event_key) between 8 and 240),
 application_id uuid not null references careers_private.applications(id) on delete restrict,
 event_type text not null check(event_type in ('interview_scheduled','interview_rescheduled','interview_cancelled','assessment_assigned','offer_issued','offer_accepted','offer_declined')),
 recipient_email text not null check(length(recipient_email) between 5 and 320),
 recipient_name text,
 subject text not null check(length(subject) between 3 and 180),
 text_body text not null check(length(text_body) between 1 and 5000),
 status text not null default 'queued' check(status in ('queued','processing','sent','failed','cancelled')),
 attempts integer not null default 0 check(attempts>=0),
 available_at timestamptz not null default now(),
 locked_at timestamptz,
 sent_at timestamptz,
 provider_message_id text,
 last_error_code text,
 created_at timestamptz not null default now()
);
create index if not exists careers_notification_outbox_due_idx on careers_private.notification_outbox(status,available_at,created_at) where status in ('queued','failed','processing');
alter table careers_private.notification_outbox enable row level security;
alter table careers_private.notification_outbox force row level security;
revoke all on careers_private.notification_outbox from public,anon,authenticated;
grant select,insert,update on careers_private.notification_outbox to barkalmo_backend;
create policy careers_notification_outbox_backend_all on careers_private.notification_outbox for all to barkalmo_backend using(true) with check(true);