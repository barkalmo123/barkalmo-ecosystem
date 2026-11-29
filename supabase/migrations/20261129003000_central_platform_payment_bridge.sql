-- Central Barkalmo payment bridge: provider credentials, fee schedules and auditable payment intents.
create table if not exists billing_private.platform_payment_accounts (
 account_id text primary key, provider text not null check(provider in ('paystack','mpesa')),
 method text not null check(method in ('paystack_checkout','mpesa_till_stk','mpesa_paybill')),
 display_name text not null check(length(trim(display_name)) between 2 and 120),
 enabled boolean not null default false, is_default boolean not null default false,
 environment text not null default 'sandbox' check(environment in ('sandbox','production')),
 shortcode text, account_reference text, currency char(3) not null default 'KES' check(currency ~ '^[A-Z]{3}$'),
 customer_prompt_required boolean not null default true,
 credentials_ciphertext text,credentials_iv text,credentials_auth_tag text,credential_key_version integer,
 verification_status text not null default 'not_verified' check(verification_status in ('not_verified','pending','verified','failed')),
 verified_at timestamptz,version integer not null default 1 check(version>0),
 created_by_account_id uuid,updated_by_account_id uuid,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check((credentials_ciphertext is null and credentials_iv is null and credentials_auth_tag is null and credential_key_version is null) or (credentials_ciphertext is not null and credentials_iv is not null and credentials_auth_tag is not null and credential_key_version=1)),
 check(provider<>'mpesa' or shortcode is not null)
);
create unique index if not exists platform_payment_accounts_one_default on billing_private.platform_payment_accounts(is_default) where is_default=true;
create index if not exists platform_payment_accounts_enabled_idx on billing_private.platform_payment_accounts(enabled,provider);
create table if not exists billing_private.platform_payment_fee_rules (
 rule_id uuid primary key default gen_random_uuid(),service_key text not null,
 charge_type text not null check(charge_type in ('merchant_commission','tenant_subscription_fee','service_platform_fee')),
 rate_basis_points integer not null default 0 check(rate_basis_points between 0 and 10000),
 enabled boolean not null default false,customer_prompt_required boolean not null default true,
 minimum_fee_minor bigint not null default 0 check(minimum_fee_minor>=0),maximum_fee_minor bigint,
 currency char(3) not null default 'KES' check(currency ~ '^[A-Z]{3}$'),
 version integer not null default 1 check(version>0),effective_from timestamptz not null default now(),updated_by_account_id uuid,updated_at timestamptz not null default now(),
 check(maximum_fee_minor is null or maximum_fee_minor>=minimum_fee_minor),unique(service_key,charge_type)
);
create index if not exists platform_payment_fee_rules_active_idx on billing_private.platform_payment_fee_rules(service_key,enabled,effective_from desc);
create table if not exists billing_private.platform_payment_intents (
 intent_id uuid primary key default gen_random_uuid(),service_key text not null,
 charge_type text not null check(charge_type in ('merchant_commission','tenant_subscription_fee','service_platform_fee')),
 payer_account_id text,payee_type text not null check(payee_type in ('merchant','tenant','barkalmo')),payee_id text,
 gross_amount_minor bigint not null check(gross_amount_minor>0),currency char(3) not null default 'KES' check(currency ~ '^[A-Z]{3}$'),
 fee_rate_basis_points integer not null check(fee_rate_basis_points between 0 and 10000),fee_amount_minor bigint not null check(fee_amount_minor>=0),net_amount_minor bigint not null check(net_amount_minor>=0),
 provider text not null check(provider in ('paystack','mpesa')),provider_account_id text references billing_private.platform_payment_accounts(account_id),
 provider_reference text,idempotency_key text not null,customer_prompt_required boolean not null default true,customer_phone text,checkout_url text,
 status text not null default 'created' check(status in ('created','pending','paid','failed','cancelled','refunded','awaiting_settlement','settled')),
 provider_payload_hash text,paid_at timestamptz,settled_at timestamptz,expires_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(service_key,idempotency_key)
);
create index if not exists platform_payment_intents_status_idx on billing_private.platform_payment_intents(status,created_at desc);
create index if not exists platform_payment_intents_payer_idx on billing_private.platform_payment_intents(payer_account_id,created_at desc);
create table if not exists billing_private.platform_payment_audit (
 audit_id uuid primary key default gen_random_uuid(),actor_account_id uuid not null,
 entity_type text not null check(entity_type in ('provider_account','fee_rule','payment_intent')),entity_id text not null,action text not null,
 reason text not null check(length(trim(reason)) between 3 and 500),before_state jsonb,after_state jsonb not null default '{}'::jsonb,created_at timestamptz not null default now()
);
alter table billing_private.platform_payment_accounts enable row level security;
alter table billing_private.platform_payment_fee_rules enable row level security;
alter table billing_private.platform_payment_intents enable row level security;
alter table billing_private.platform_payment_audit enable row level security;
revoke all on billing_private.platform_payment_accounts,billing_private.platform_payment_fee_rules,billing_private.platform_payment_intents,billing_private.platform_payment_audit from anon,authenticated;
grant select,insert,update,delete on billing_private.platform_payment_accounts,billing_private.platform_payment_fee_rules,billing_private.platform_payment_intents,billing_private.platform_payment_audit to service_role;
insert into billing_private.platform_payment_fee_rules(service_key,charge_type,rate_basis_points,enabled,customer_prompt_required)
values('*','merchant_commission',0,false,true),('*','tenant_subscription_fee',0,false,true),('*','service_platform_fee',0,false,true)
on conflict(service_key,charge_type) do nothing;
