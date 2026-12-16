-- Cinema Studio plan catalogue and account entitlement foundation.
-- Premium checkout is not activated by this migration; verified payment integration is a release gate.

alter table public.cinema_plan_entitlements
  add column if not exists price_amount numeric(12,2) not null default 0,
  add column if not exists currency char(3) not null default 'KES',
  add column if not exists billing_interval text not null default 'month';

do $$
begin
  if not exists (select 1 from pg_constraint where conname='cinema_plan_price_nonnegative') then
    alter table public.cinema_plan_entitlements add constraint cinema_plan_price_nonnegative check (price_amount >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname='cinema_plan_currency_iso') then
    alter table public.cinema_plan_entitlements add constraint cinema_plan_currency_iso check (currency ~ '^[A-Z]{3}$');
  end if;
  if not exists (select 1 from pg_constraint where conname='cinema_plan_billing_interval_valid') then
    alter table public.cinema_plan_entitlements add constraint cinema_plan_billing_interval_valid check (billing_interval in ('month','year'));
  end if;
end $$;

create table if not exists public.cinema_account_entitlements (
  account_id uuid primary key references auth.users(id) on delete cascade,
  plan_key text not null references public.cinema_plan_entitlements(plan_key),
  status text not null default 'active' check (status in ('pending','active','past_due','cancelled','expired')),
  source text not null default 'admin' check (source in ('admin','payment','subscription')),
  payment_reference text unique,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cinema_account_entitlements_plan_status_idx
  on public.cinema_account_entitlements(plan_key,status,ends_at);

alter table public.cinema_account_entitlements enable row level security;
drop policy if exists cinema_account_entitlements_owner_read on public.cinema_account_entitlements;
create policy cinema_account_entitlements_owner_read
  on public.cinema_account_entitlements for select to authenticated
  using (account_id = (select auth.uid()));

insert into public.cinema_plan_entitlements
  (plan_key,enabled,max_video_seconds,monthly_credits,max_resolution,storage_limit_bytes,allow_long_form,price_amount,currency,billing_interval,policy)
values
  ('free',true,5,500,'720p',536870912,false,0,'KES','month','{"sceneMaxSeconds":10,"exports":"standard"}'::jsonb),
  ('premium',false,7200,720000,'1080p',21474836480,true,0,'KES','month','{"sceneMaxSeconds":10,"exports":"premium"}'::jsonb)
on conflict (plan_key) do nothing;

create table if not exists public.cinema_plan_entitlement_audit (
  id uuid primary key default gen_random_uuid(),
  plan_key text not null references public.cinema_plan_entitlements(plan_key),
  actor_id uuid not null references auth.users(id),
  before_state jsonb not null,
  after_state jsonb not null,
  reason text not null,
  created_at timestamptz not null default now()
);
create index if not exists cinema_plan_entitlement_audit_plan_idx
  on public.cinema_plan_entitlement_audit(plan_key,created_at desc);
alter table public.cinema_plan_entitlement_audit enable row level security;

create unique index if not exists cinema_monthly_plan_grant_unique_idx
  on public.cinema_credit_ledger(owner_id,(metadata->>'planPeriod'))
  where entry_type='grant' and metadata->>'source'='monthly_plan_entitlement';

-- Premium checkout reuses Barkalmo's centrally encrypted Paystack account.
create table if not exists public.cinema_payment_checkouts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  plan_key text not null references public.cinema_plan_entitlements(plan_key),
  billing_interval text not null check (billing_interval in ('month','year')),
  provider text not null default 'paystack' check (provider='paystack'),
  provider_account_id text not null,
  provider_reference text not null unique,
  idempotency_key text not null,
  amount_minor bigint not null check (amount_minor>0),
  currency char(3) not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'initiating' check (status in ('initiating','pending','paid','failed','expired')),
  checkout_url text,
  display_text text,
  mobile_money_phone text,
  provider_payload jsonb not null default '{}'::jsonb,
  expires_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(account_id,idempotency_key)
);
create index if not exists cinema_payment_checkouts_account_idx
  on public.cinema_payment_checkouts(account_id,created_at desc);
create index if not exists cinema_payment_checkouts_status_idx
  on public.cinema_payment_checkouts(status,created_at);

create table if not exists public.cinema_payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider='paystack'),
  event_id text not null,
  provider_reference text,
  payload_hash text not null,
  status text not null default 'received' check (status in ('received','processed','ignored','failed')),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  failure_code text,
  unique(provider,event_id)
);
create index if not exists cinema_payment_webhook_reference_idx
  on public.cinema_payment_webhook_events(provider_reference,received_at desc);

alter table public.cinema_payment_checkouts enable row level security;
alter table public.cinema_payment_webhook_events enable row level security;
revoke all on public.cinema_payment_checkouts,public.cinema_payment_webhook_events from anon,authenticated;
grant select,insert,update,delete on public.cinema_payment_checkouts,public.cinema_payment_webhook_events to service_role;
