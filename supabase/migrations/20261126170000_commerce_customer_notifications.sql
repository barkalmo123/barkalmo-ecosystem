create table if not exists commerce.customer_notifications (
  notification_id uuid primary key default gen_random_uuid(),
  event_key text not null unique check (length(event_key) between 8 and 240),
  account_id text not null,
  tenant_id text not null,
  order_id text not null references commerce.orders(order_id) on delete restrict,
  event_type text not null check (event_type in ('order_received','payment_confirmed','fulfilment_updated')),
  title text not null check (length(title) between 2 and 160),
  body text not null check (length(body) between 2 and 500),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (tenant_id,order_id) references commerce.orders(tenant_id,order_id) on delete restrict
);
create index if not exists commerce_customer_notifications_account_created_idx
  on commerce.customer_notifications(account_id,created_at desc);
create index if not exists commerce_customer_notifications_unread_idx
  on commerce.customer_notifications(account_id,created_at desc) where read_at is null;
alter table commerce.customer_notifications enable row level security;
alter table commerce.customer_notifications force row level security;
revoke all on commerce.customer_notifications from public,anon,authenticated;
grant select,insert,update on commerce.customer_notifications to barkalmo_backend;
drop policy if exists commerce_customer_notifications_backend_all on commerce.customer_notifications;
create policy commerce_customer_notifications_backend_all on commerce.customer_notifications
  for all to barkalmo_backend using(true) with check(true);
