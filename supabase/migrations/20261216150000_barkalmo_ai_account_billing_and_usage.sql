-- Central Barkalmo AI account subscriptions and durable usage reservations.
-- Service-role only. Does not reuse merchant subscriptions or Cinema Studio entitlements.
create schema if not exists ai_billing_private;

create table if not exists ai_billing_private.account_subscriptions (
  subscription_id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null,
  billing_interval text not null check (billing_interval in ('month','year')),
  status text not null check (status in ('pending','active','past_due','grace','suspended','cancelled','expired')),
  current_period_start timestamptz not null,
  current_period_end timestamptz not null,
  grace_ends_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (current_period_end > current_period_start)
);
create unique index if not exists ai_account_one_current_subscription
  on ai_billing_private.account_subscriptions(account_id)
  where status in ('pending','active','past_due','grace','suspended');
create index if not exists ai_account_subscriptions_lookup
  on ai_billing_private.account_subscriptions(account_id,updated_at desc);

create table if not exists ai_billing_private.usage_reservations (
  reservation_id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null,
  feature text not null,
  units integer not null check (units > 0),
  idempotency_key text not null,
  request_hash text not null,
  plan_version integer,
  status text not null default 'reserved' check (status in ('reserved','committed','released','expired')),
  expires_at timestamptz not null,
  outcome_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(account_id,product_id,feature,idempotency_key)
);
create index if not exists ai_usage_reservations_quota
  on ai_billing_private.usage_reservations(account_id,product_id,feature,status,expires_at);

create table if not exists ai_billing_private.usage_events (
  event_id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null,
  feature text not null,
  units integer not null check (units > 0),
  event_type text not null check (event_type in ('usage_committed','usage_adjusted')),
  reservation_id uuid references ai_billing_private.usage_reservations(reservation_id),
  outcome_id text,
  idempotency_key text not null,
  occurred_at timestamptz not null default now(),
  unique(account_id,idempotency_key)
);
create index if not exists ai_usage_events_period
  on ai_billing_private.usage_events(account_id,product_id,feature,occurred_at desc);

alter table ai_billing_private.account_subscriptions enable row level security;
alter table ai_billing_private.usage_reservations enable row level security;
alter table ai_billing_private.usage_events enable row level security;
revoke all on all tables in schema ai_billing_private from anon,authenticated;
grant usage on schema ai_billing_private to service_role;
grant select,insert,update,delete on all tables in schema ai_billing_private to service_role;
