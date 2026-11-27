create table if not exists academy_private.billing_settings (
  singleton boolean primary key default true check (singleton),
  activation_fee_amount numeric(12,2) check (activation_fee_amount is null or activation_fee_amount >= 0),
  activation_fee_currency char(3) not null default 'KES' check (activation_fee_currency = 'KES'),
  updated_by_account_id uuid,
  updated_at timestamptz not null default now()
);
insert into academy_private.billing_settings(singleton,activation_fee_amount,activation_fee_currency)
values(true,null,'KES') on conflict(singleton) do nothing;

create table if not exists academy_private.learner_billing_accounts (
  id uuid primary key default gen_random_uuid(),
  learner_account_id uuid not null,
  currency char(3) not null default 'KES',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(learner_account_id,currency)
);

create table if not exists academy_private.billing_items (
  id uuid primary key default gen_random_uuid(),
  billing_account_id uuid not null references academy_private.learner_billing_accounts(id) on delete restrict,
  learner_account_id uuid not null,
  enrollment_id uuid references academy_private.enrollments(id) on delete restrict,
  item_type text not null check(item_type in ('activation_fee','course_fee')),
  description text not null,
  amount numeric(12,2) not null check(amount >= 0),
  currency char(3) not null default 'KES',
  created_at timestamptz not null default now(),
  unique(enrollment_id,item_type)
);
create unique index if not exists academy_billing_activation_once_idx
  on academy_private.billing_items(learner_account_id,currency)
  where item_type='activation_fee';
create index if not exists academy_billing_items_account_idx
  on academy_private.billing_items(billing_account_id,created_at,id);

create table if not exists academy_private.billing_payments (
  id uuid primary key default gen_random_uuid(),
  billing_account_id uuid not null references academy_private.learner_billing_accounts(id) on delete restrict,
  learner_account_id uuid not null,
  provider text not null default 'paystack' check(provider='paystack'),
  reference text not null unique,
  amount numeric(12,2) not null check(amount > 0),
  currency char(3) not null default 'KES',
  status text not null default 'pending' check(status in ('pending','paid','failed')),
  authorization_url text,
  access_code text,
  provider_transaction_id text,
  channel text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists academy_billing_payments_learner_idx
  on academy_private.billing_payments(learner_account_id,created_at desc);

create table if not exists academy_private.billing_allocations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references academy_private.billing_payments(id) on delete restrict,
  billing_item_id uuid not null references academy_private.billing_items(id) on delete restrict,
  amount numeric(12,2) not null check(amount > 0),
  created_at timestamptz not null default now(),
  unique(payment_id,billing_item_id)
);
create index if not exists academy_billing_allocations_item_idx
  on academy_private.billing_allocations(billing_item_id,created_at);

create table if not exists academy_private.billing_events (
  id uuid primary key default gen_random_uuid(),
  billing_account_id uuid not null references academy_private.learner_billing_accounts(id) on delete restrict,
  payment_id uuid references academy_private.billing_payments(id) on delete restrict,
  actor_account_id uuid,
  event_type text not null check(event_type in ('activation_fee_set','payment_initialized','payment_verified','payment_failed','payment_allocated')),
  note text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists academy_billing_events_account_idx
  on academy_private.billing_events(billing_account_id,created_at desc);

do $$
declare t text;
begin
 foreach t in array array['billing_settings','learner_billing_accounts','billing_items','billing_payments','billing_allocations','billing_events'] loop
  execute format('alter table academy_private.%I enable row level security',t);
  execute format('alter table academy_private.%I force row level security',t);
  execute format('revoke all on academy_private.%I from anon, authenticated',t);
 end loop;
end $$;
