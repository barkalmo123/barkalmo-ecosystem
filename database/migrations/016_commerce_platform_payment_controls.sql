-- Administrator-controlled pricing and payment-flow policy for Barkalmo's three payment modules.
begin;
create table if not exists commerce.payment_module_settings (
  module_id text primary key check (module_id in ('payment_collection','automatic_payouts','business_profiles')),
  display_name text not null,
  enabled boolean not null default false,
  currency char(3) not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  service_amount_minor bigint check (service_amount_minor is null or service_amount_minor >= 0),
  minimum_amount_minor bigint check (minimum_amount_minor is null or minimum_amount_minor >= 0),
  maximum_amount_minor bigint check (maximum_amount_minor is null or maximum_amount_minor >= 0),
  platform_fee_bps integer not null default 0 check (platform_fee_bps between 0 and 10000),
  provider_methods jsonb not null default '[]'::jsonb check (jsonb_typeof(provider_methods)='array'),
  provider_status text not null default 'not-configured' check (provider_status in ('not-configured','pending-verification','verified','restricted','failed')),
  provider_reference text,
  provider_verified_at timestamptz,
  admin_approval_required boolean not null default true,
  automatic_release_enabled boolean not null default false,
  updated_by_account_id text,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (maximum_amount_minor is null or minimum_amount_minor is null or maximum_amount_minor >= minimum_amount_minor),
  check (not enabled or provider_status='verified'),
  constraint payment_module_settings_payout_release_check check (not automatic_release_enabled or (module_id='automatic_payouts' and provider_status='verified'))
);
insert into commerce.payment_module_settings(module_id,display_name) values
 ('payment_collection','Payment collection'),
 ('automatic_payouts','Automatic payouts and transfers'),
 ('business_profiles','Business profiles and transaction separation')
on conflict (module_id) do nothing;
create table if not exists commerce.payment_module_audit (
  audit_id text primary key,
  module_id text not null references commerce.payment_module_settings(module_id),
  actor_account_id text not null,
  action text not null,
  reason text not null check (char_length(reason) between 12 and 500),
  before_state jsonb not null,
  after_state jsonb not null,
  occurred_at timestamptz not null default now()
);
create index if not exists payment_module_audit_module_time_idx on commerce.payment_module_audit(module_id,occurred_at desc);
alter table commerce.payment_module_settings enable row level security;
alter table commerce.payment_module_settings force row level security;
alter table commerce.payment_module_audit enable row level security;
alter table commerce.payment_module_audit force row level security;
revoke all on commerce.payment_module_settings from anon,authenticated;
revoke all on commerce.payment_module_audit from anon,authenticated;
grant select,insert,update on commerce.payment_module_settings to service_role;
grant select,insert on commerce.payment_module_audit to service_role;
commit;