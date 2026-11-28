-- LMS School product subscriptions are owned by Barkalmo ecosystem accounts.
create schema if not exists billing_private;

create table if not exists billing_private.lms_school_subscription_plans (
  plan_code text primary key,
  name text not null,
  description text not null default '',
  currency char(3) not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  monthly_price_minor bigint not null default 0 check (monthly_price_minor >= 0),
  annual_price_minor bigint not null default 0 check (annual_price_minor >= 0),
  features jsonb not null default '[]'::jsonb check (jsonb_typeof(features)='array'),
  quotas jsonb not null default '{}'::jsonb check (jsonb_typeof(quotas)='object'),
  active boolean not null default true,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists billing_private.lms_school_account_subscriptions (
  account_id text primary key references identity_private.accounts(id) on delete cascade,
  plan_code text not null references billing_private.lms_school_subscription_plans(plan_code),
  status text not null check (status in ('pending','active','past_due','grace','suspended','cancelled','expired')),
  billing_interval text not null check (billing_interval in ('month','year')),
  source text not null check (source in ('gift','manual','paid')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  grace_ends_at timestamptz,
  payment_reference text,
  notes text not null default '',
  source_version bigint not null default 1,
  assigned_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (current_period_end is null or current_period_start is null or current_period_end > current_period_start),
  check (source <> 'paid' or payment_reference is not null)
);
create index if not exists lms_school_subscriptions_status_idx on billing_private.lms_school_account_subscriptions(status,updated_at desc);
create index if not exists lms_school_subscriptions_plan_idx on billing_private.lms_school_account_subscriptions(plan_code);

create table if not exists billing_private.lms_school_subscription_audit (
  id uuid primary key default gen_random_uuid(),
  account_id text not null references identity_private.accounts(id) on delete cascade,
  actor_account_id text not null,
  action text not null,
  before_state jsonb,
  after_state jsonb not null,
  reason text not null,
  created_at timestamptz not null default now()
);
create index if not exists lms_school_subscription_audit_account_idx on billing_private.lms_school_subscription_audit(account_id,created_at desc);

create table if not exists billing_private.lms_school_entitlement_outbox (
  id uuid primary key default gen_random_uuid(),
  account_id text not null references identity_private.accounts(id) on delete cascade,
  source_version bigint not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending','synced','failed')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique(account_id,source_version)
);
create index if not exists lms_school_entitlement_outbox_pending_idx on billing_private.lms_school_entitlement_outbox(status,created_at);

revoke all on all tables in schema billing_private from anon, authenticated;
