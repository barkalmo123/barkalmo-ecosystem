-- Proposal only: do not apply until the Super Admin billing policy and service mappings are approved.
-- Extends central Barkalmo billing for merchant service registration, service subscriptions,
-- and deductions on rendered services. Existing merchant-owned checkout/provider settings are untouched.

alter table billing_private.platform_payment_fee_rules
  drop constraint if exists platform_payment_fee_rules_charge_type_check;
alter table billing_private.platform_payment_fee_rules
  add constraint platform_payment_fee_rules_charge_type_check
  check (charge_type in (
    'merchant_commission',
    'tenant_subscription_fee',
    'service_platform_fee',
    'merchant_registration_fee',
    'merchant_service_subscription',
    'service_rendered_deduction'
  ));

alter table billing_private.platform_payment_intents
  drop constraint if exists platform_payment_intents_charge_type_check;
alter table billing_private.platform_payment_intents
  add constraint platform_payment_intents_charge_type_check
  check (charge_type in (
    'merchant_commission',
    'tenant_subscription_fee',
    'service_platform_fee',
    'merchant_registration_fee',
    'merchant_service_subscription',
    'service_rendered_deduction'
  ));

-- Each merchant/account service activation is billed independently, so LMS, eShops,
-- e-commerce and other modules can have different one-time registration prices.
create table if not exists billing_private.platform_service_registrations (
  registration_id uuid primary key default gen_random_uuid(),
  account_id text not null,
  merchant_id text,
  service_key text not null,
  service_label text not null,
  registration_fee_minor bigint not null default 0 check (registration_fee_minor >= 0),
  currency char(3) not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  payment_intent_id uuid references billing_private.platform_payment_intents(intent_id),
  status text not null default 'draft'
    check (status in ('draft','awaiting_payment','paid','approved','active','rejected','cancelled','refunded')),
  requested_at timestamptz not null default now(),
  paid_at timestamptz,
  approved_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, service_key, registration_id)
);
create index if not exists platform_service_registrations_account_idx
  on billing_private.platform_service_registrations(account_id, created_at desc);
create index if not exists platform_service_registrations_merchant_idx
  on billing_private.platform_service_registrations(merchant_id, service_key, status);

-- Recurring subscription lifecycle for each registered merchant/account service.
-- A successful payment is required before the paid period is extended.
create table if not exists billing_private.platform_service_subscriptions (
  subscription_id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references billing_private.platform_service_registrations(registration_id),
  account_id text not null,
  merchant_id text,
  service_key text not null,
  plan_code text not null,
  billing_interval text not null check (billing_interval in ('month','quarter','year')),
  amount_minor bigint not null check (amount_minor >= 0),
  currency char(3) not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'pending'
    check (status in ('pending','active','past_due','grace','suspended','cancelled','expired')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  grace_ends_at timestamptz,
  next_payment_intent_id uuid references billing_private.platform_payment_intents(intent_id),
  last_payment_reference text,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (current_period_end is null or current_period_start is null or current_period_end > current_period_start)
);
create unique index if not exists platform_service_subscriptions_one_live_per_service
  on billing_private.platform_service_subscriptions(account_id, service_key)
  where status in ('pending','active','past_due','grace','suspended');
create index if not exists platform_service_subscriptions_due_idx
  on billing_private.platform_service_subscriptions(status, current_period_end);

-- Immutable calculation snapshot for a verified rendered-service payment.
-- The deduction is calculated from the rule version effective at payment time.
-- Provider fees are intentionally not included in Barkalmo's deduction.
create table if not exists billing_private.platform_service_deduction_entries (
  deduction_id uuid primary key default gen_random_uuid(),
  payment_intent_id uuid not null references billing_private.platform_payment_intents(intent_id),
  service_key text not null,
  department_id text,
  employee_id text,
  merchant_id text,
  gross_amount_minor bigint not null check (gross_amount_minor > 0),
  deduction_rate_basis_points integer not null check (deduction_rate_basis_points between 0 and 10000),
  deduction_amount_minor bigint not null check (deduction_amount_minor >= 0),
  net_amount_minor bigint not null check (net_amount_minor >= 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  rule_id uuid references billing_private.platform_payment_fee_rules(rule_id),
  rule_version integer,
  status text not null default 'recorded'
    check (status in ('recorded','approved','payable','paid','reversed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (payment_intent_id),
  check (deduction_amount_minor + net_amount_minor = gross_amount_minor)
);
create index if not exists platform_service_deduction_department_idx
  on billing_private.platform_service_deduction_entries(department_id, created_at desc);
create index if not exists platform_service_deduction_employee_idx
  on billing_private.platform_service_deduction_entries(employee_id, created_at desc);
create index if not exists platform_service_deduction_merchant_idx
  on billing_private.platform_service_deduction_entries(merchant_id, created_at desc);

alter table billing_private.platform_service_registrations enable row level security;
alter table billing_private.platform_service_subscriptions enable row level security;
alter table billing_private.platform_service_deduction_entries enable row level security;
revoke all on billing_private.platform_service_registrations,
  billing_private.platform_service_subscriptions,
  billing_private.platform_service_deduction_entries from anon, authenticated;
grant select, insert, update, delete on billing_private.platform_service_registrations,
  billing_private.platform_service_subscriptions,
  billing_private.platform_service_deduction_entries to service_role;
