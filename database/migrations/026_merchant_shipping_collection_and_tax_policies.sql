alter table commerce.shipping_profiles add column if not exists allow_collection boolean not null default false;

create table if not exists commerce.merchant_tax_policies (
 tax_policy_id text primary key,
 tenant_id text not null references commerce.merchant_tenants(tenant_id),
 country_code character(2) not null,
 currency character(3) not null,
 tax_registration_status text not null check(tax_registration_status in ('registered','not_registered')),
 tax_name text not null,
 rate_basis_points integer not null check(rate_basis_points between 0 and 3000),
 apply_to_shipping boolean not null default false,
 status text not null default 'active' check(status in ('active','inactive')),
 effective_from timestamptz not null default now(),
 created_by_account_id text not null,
 updated_by_account_id text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint merchant_tax_registration_rate_check check(
  (tax_registration_status='not_registered' and rate_basis_points=0)
  or (tax_registration_status='registered' and rate_basis_points>0)
 )
);
create unique index if not exists merchant_tax_policy_active_unique
 on commerce.merchant_tax_policies(tenant_id,country_code,currency)
 where status='active';
create index if not exists merchant_tax_policy_lookup_idx
 on commerce.merchant_tax_policies(tenant_id,country_code,currency,status,effective_from desc);

alter table commerce.merchant_tax_policies enable row level security;
alter table commerce.merchant_tax_policies force row level security;
revoke all on commerce.merchant_tax_policies from anon,authenticated;
grant select,insert,update on commerce.merchant_tax_policies to service_role;