create table if not exists commerce.notification_channel_outbox (
 delivery_id uuid primary key default gen_random_uuid(),
 notification_id uuid not null references commerce.notification_outbox(notification_id) on delete cascade,
 channel text not null check(channel in ('sms','whatsapp')),
 destination text not null,
 payload jsonb not null default '{}'::jsonb,
 status text not null default 'queued' check(status in ('queued','processing','sent','failed','dead')),
 attempts integer not null default 0 check(attempts>=0),
 available_at timestamptz not null default now(),
 locked_at timestamptz,
 sent_at timestamptz,
 provider_message_id text,
 last_error_code text,
 created_at timestamptz not null default now(),
 unique(notification_id,channel)
);
create index if not exists notification_channel_outbox_ready_idx on commerce.notification_channel_outbox(status,available_at,created_at);
alter table commerce.notification_channel_outbox enable row level security;
alter table commerce.notification_channel_outbox force row level security;
revoke all on commerce.notification_channel_outbox from public,anon,authenticated;
grant select,insert,update on commerce.notification_channel_outbox to barkalmo_backend;
drop policy if exists commerce_notification_channel_outbox_backend_all on commerce.notification_channel_outbox;
create policy commerce_notification_channel_outbox_backend_all on commerce.notification_channel_outbox for all to barkalmo_backend using(true) with check(true);
