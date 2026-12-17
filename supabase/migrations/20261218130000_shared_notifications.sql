-- Shared Barkalmo in-app and transactional email notifications.
-- Uses central identity accounts; products publish idempotent notification intents.
create table if not exists identity_private.notifications (
  notification_id uuid primary key default gen_random_uuid(),
  event_key text not null unique check (length(event_key) between 8 and 300),
  account_id text not null references identity_private.accounts(id) on delete restrict,
  product_id text not null check (product_id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  event_type text not null check (length(event_type) between 3 and 100),
  title text not null check (length(title) between 2 and 160),
  body text not null check (length(body) between 2 and 1200),
  variables jsonb not null default '{}'::jsonb check (jsonb_typeof(variables)='object'),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists identity_notifications_account_created_idx
  on identity_private.notifications(account_id,created_at desc);
create index if not exists identity_notifications_unread_idx
  on identity_private.notifications(account_id,created_at desc) where read_at is null;

create table if not exists identity_private.notification_delivery_outbox (
  delivery_id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references identity_private.notifications(notification_id) on delete cascade,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  channel text not null check (channel in ('email')),
  idempotency_key text not null unique check (length(idempotency_key) between 8 and 300),
  template_id text not null check (length(template_id) between 3 and 160),
  variables jsonb not null default '{}'::jsonb check (jsonb_typeof(variables)='object'),
  status text not null default 'queued' check (status in ('queued','processing','sent','failed','dead')),
  attempts integer not null default 0 check (attempts>=0),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  last_error_code text,
  created_at timestamptz not null default now(),
  unique(notification_id,channel)
);
create index if not exists identity_notification_delivery_ready_idx
  on identity_private.notification_delivery_outbox(status,available_at,created_at)
  where status in ('queued','failed','processing');

alter table identity_private.notifications enable row level security;
alter table identity_private.notifications force row level security;
alter table identity_private.notification_delivery_outbox enable row level security;
alter table identity_private.notification_delivery_outbox force row level security;
revoke all on identity_private.notifications from public,anon,authenticated,service_role;
revoke all on identity_private.notification_delivery_outbox from public,anon,authenticated,service_role;
grant select,insert,update,delete on identity_private.notifications to barkalmo_backend;
grant select,insert,update,delete on identity_private.notification_delivery_outbox to barkalmo_backend;
drop policy if exists identity_notifications_backend_all on identity_private.notifications;
create policy identity_notifications_backend_all on identity_private.notifications for all to barkalmo_backend using(true) with check(true);
drop policy if exists identity_notification_delivery_backend_all on identity_private.notification_delivery_outbox;
create policy identity_notification_delivery_backend_all on identity_private.notification_delivery_outbox for all to barkalmo_backend using(true) with check(true);
