create unique index if not exists storefronts_custom_domain_unique
 on commerce.storefronts(lower(custom_domain))
 where custom_domain is not null and length(trim(custom_domain))>0;

create table if not exists commerce.merchant_payment_accounts (
 payment_account_id text primary key,
 tenant_id text not null references commerce.merchant_tenants(tenant_id),
 provider text not null check(provider in ('mpesa')),
 method text not null check(method in ('till','paybill','daraja_stk')),
 display_name text not null,
 shortcode text not null,
 account_reference text,
 environment text not null default 'sandbox' check(environment in ('sandbox','production')),
 credentials_ciphertext text,
 credentials_iv text,
 credentials_auth_tag text,
 credential_key_version integer,
 status text not null default 'pending' check(status in ('pending','configured','verification_pending','verified','rejected','disabled')),
 verified_at timestamptz,
 enabled boolean not null default false,
 created_by_account_id text not null,
 updated_by_account_id text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint merchant_payment_credentials_complete check (
   (method in ('till','paybill') and credentials_ciphertext is null and credentials_iv is null and credentials_auth_tag is null)
   or
   (method='daraja_stk' and ((credentials_ciphertext is null and credentials_iv is null and credentials_auth_tag is null) or (credentials_ciphertext is not null and credentials_iv is not null and credentials_auth_tag is not null and credential_key_version is not null)))
 )
);
create unique index if not exists merchant_payment_accounts_shortcode_unique
 on commerce.merchant_payment_accounts(tenant_id,provider,method,shortcode);
create index if not exists merchant_payment_accounts_tenant_idx on commerce.merchant_payment_accounts(tenant_id,status);

create table if not exists commerce.merchant_payment_attempts (
 payment_attempt_id text primary key,
 tenant_id text not null references commerce.merchant_tenants(tenant_id),
 payment_account_id text not null references commerce.merchant_payment_accounts(payment_account_id),
 order_id text,
 account_id text not null,
 idempotency_key text not null,
 phone_number text not null,
 amount_minor bigint not null check(amount_minor>0),
 currency character(3) not null default 'KES',
 status text not null default 'initiating' check(status in ('initiating','pending','succeeded','failed','cancelled','expired')),
 provider_checkout_request_id text,
 provider_merchant_request_id text,
 provider_receipt_number text,
 provider_response_code text,
 failure_code text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(tenant_id,idempotency_key)
);
create unique index if not exists merchant_payment_attempt_provider_checkout_unique
 on commerce.merchant_payment_attempts(provider_checkout_request_id)
 where provider_checkout_request_id is not null;
create index if not exists merchant_payment_attempts_tenant_time_idx on commerce.merchant_payment_attempts(tenant_id,created_at desc);

alter table commerce.merchant_payment_accounts enable row level security;
alter table commerce.merchant_payment_accounts force row level security;
alter table commerce.merchant_payment_attempts enable row level security;
alter table commerce.merchant_payment_attempts force row level security;
revoke all on commerce.merchant_payment_accounts,commerce.merchant_payment_attempts from anon,authenticated;
grant select,insert,update on commerce.merchant_payment_accounts to service_role;
grant select,insert,update on commerce.merchant_payment_attempts to service_role;