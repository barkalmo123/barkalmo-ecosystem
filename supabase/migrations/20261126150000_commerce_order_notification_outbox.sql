create table if not exists commerce.notification_outbox (
  notification_id uuid primary key default gen_random_uuid(),
  event_key text not null unique check (length(event_key) between 8 and 240),
  tenant_id text not null,
  order_id text not null,
  customer_id text not null,
  event_type text not null check (event_type in ('order_received','payment_confirmed','fulfilment_updated')),
  variables jsonb not null default '{}'::jsonb check (jsonb_typeof(variables)='object'),
  status text not null default 'queued' check (status in ('queued','processing','sent','failed','dead')),
  attempts integer not null default 0 check (attempts>=0),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  last_error_code text,
  created_at timestamptz not null default now(),
  foreign key (tenant_id,order_id) references commerce.orders(tenant_id,order_id) on delete restrict,
  foreign key (tenant_id,customer_id) references commerce.customers(tenant_id,customer_id) on delete restrict
);
create index if not exists commerce_notification_outbox_due_idx
  on commerce.notification_outbox(status,available_at,created_at)
  where status in ('queued','failed','processing');
alter table commerce.notification_outbox enable row level security;
alter table commerce.notification_outbox force row level security;
revoke all on commerce.notification_outbox from public,anon,authenticated;
grant select,insert,update on commerce.notification_outbox to barkalmo_backend;
drop policy if exists commerce_notification_outbox_backend_all on commerce.notification_outbox;
create policy commerce_notification_outbox_backend_all on commerce.notification_outbox
  for all to barkalmo_backend using(true) with check(true);
