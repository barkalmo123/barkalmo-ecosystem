-- Barkalmo merchant commerce foundation.
-- PROPOSAL ONLY: not applied to Supabase or any production database.
-- Review provider, tax, privacy and accounting requirements before migration.

begin;
create schema if not exists commerce;

create table if not exists commerce.merchant_applications (
  application_id text primary key,
  applicant_account_id text not null,
  business_name text not null,
  business_type text not null check (business_type in ('individual','sole-proprietor','partnership','limited-company','nonprofit','other')),
  country_code char(2) not null,
  contact_email text,
  contact_phone text,
  business_description text,
  status text not null default 'draft' check (status in ('draft','submitted','under-review','needs-information','approved','rejected','suspended')),
  reviewer_account_id text,
  review_note text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists merchant_applications_status_idx on commerce.merchant_applications(status, submitted_at);

create table if not exists commerce.merchant_tenants (
  tenant_id text primary key,
  application_id text not null unique references commerce.merchant_applications(application_id),
  owner_account_id text not null,
  legal_business_name text not null,
  trading_name text,
  country_code char(2) not null,
  default_currency char(3),
  status text not null default 'provisioning' check (status in ('provisioning','active','restricted','suspended','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, owner_account_id)
);
create index if not exists merchant_tenants_owner_idx on commerce.merchant_tenants(owner_account_id);

create table if not exists commerce.merchant_memberships (
  membership_id text primary key,
  tenant_id text not null references commerce.merchant_tenants(tenant_id),
  account_id text not null,
  role text not null check (role in ('owner','administrator','store-manager','orders-manager','catalog-manager','finance-viewer','support-agent')),
  permissions jsonb not null default '[]'::jsonb,
  status text not null default 'invited' check (status in ('invited','active','suspended','revoked')),
  created_at timestamptz not null default now(),
  unique (tenant_id, account_id)
);
create index if not exists merchant_memberships_account_idx on commerce.merchant_memberships(account_id, status);

create table if not exists commerce.connected_payment_accounts (
  connection_id text primary key,
  tenant_id text not null references commerce.merchant_tenants(tenant_id),
  provider text not null,
  provider_account_reference text,
  country_code char(2) not null,
  onboarding_status text not null default 'not-started' check (onboarding_status in ('not-started','link-created','pending-provider-review','needs-information','restricted','enabled','rejected','disconnected')),
  capabilities jsonb not null default '[]'::jsonb,
  requirements_due jsonb not null default '[]'::jsonb,
  last_provider_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, provider)
);

create table if not exists commerce.storefronts (
  storefront_id text primary key,
  tenant_id text not null references commerce.merchant_tenants(tenant_id),
  slug text not null unique,
  name text not null,
  custom_domain text unique,
  theme_id text,
  status text not null default 'draft' check (status in ('draft','review','published','suspended','archived')),
  seo jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists storefronts_tenant_idx on commerce.storefronts(tenant_id, status);
create unique index if not exists storefronts_tenant_storefront_uq on commerce.storefronts(tenant_id,storefront_id);

create table if not exists commerce.orders (
  order_id text primary key,
  tenant_id text not null references commerce.merchant_tenants(tenant_id),
  storefront_id text not null references commerce.storefronts(storefront_id),
  customer_reference text,
  currency char(3) not null,
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  shipping_minor bigint not null default 0 check (shipping_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  total_minor bigint not null check (total_minor >= 0),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','pending','paid','partially-refunded','refunded','failed')),
  fulfilment_status text not null default 'new' check (fulfilment_status in ('new','processing','ready','dispatched','completed','cancelled','returned')),
  created_at timestamptz not null default now(),
  check (total_minor = subtotal_minor + tax_minor + shipping_minor - discount_minor)
);
create index if not exists orders_tenant_created_idx on commerce.orders(tenant_id, created_at desc);

create table if not exists commerce.ledger_entries (
  entry_id text primary key,
  tenant_id text not null references commerce.merchant_tenants(tenant_id),
  entry_type text not null check (entry_type in ('sale','platform-fee','provider-fee','refund','chargeback','reserve-hold','reserve-release','settlement','payout','payout-reversal','adjustment')),
  direction text not null check (direction in ('credit','debit')),
  amount_minor bigint not null check (amount_minor >= 0),
  currency char(3) not null,
  status text not null default 'pending' check (status in ('pending','posted','reversed','failed')),
  source_reference text not null,
  related_entry_id text references commerce.ledger_entries(entry_id),
  description text,
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  unique (tenant_id, source_reference, entry_type)
);
create index if not exists ledger_tenant_time_idx on commerce.ledger_entries(tenant_id, occurred_at desc);

create table if not exists commerce.merchant_audit_events (
  audit_id text primary key,
  tenant_id text references commerce.merchant_tenants(tenant_id),
  application_id text references commerce.merchant_applications(application_id),
  actor_account_id text not null,
  action text not null,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);
create index if not exists merchant_audit_tenant_time_idx on commerce.merchant_audit_events(tenant_id, occurred_at desc);

-- Ledger history is append-only. Corrections must be compensating entries.
create or replace function commerce.reject_ledger_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'Merchant ledger is append-only; post a compensating entry instead';
end;
$$;
drop trigger if exists ledger_entries_no_update on commerce.ledger_entries;
create trigger ledger_entries_no_update before update or delete on commerce.ledger_entries
for each row execute function commerce.reject_ledger_mutation();

alter table commerce.merchant_applications enable row level security;
alter table commerce.merchant_tenants enable row level security;
alter table commerce.merchant_memberships enable row level security;
alter table commerce.connected_payment_accounts enable row level security;
alter table commerce.storefronts enable row level security;
alter table commerce.orders enable row level security;
alter table commerce.ledger_entries enable row level security;
alter table commerce.merchant_audit_events enable row level security;

-- Backend-only until tenant-scoped policies and trusted API routes are reviewed.
revoke all on schema commerce from public, anon, authenticated;
revoke all on all tables in schema commerce from public, anon, authenticated;
grant usage on schema commerce to service_role;
grant select, insert, update, delete on all tables in schema commerce to service_role;
grant usage, select on all sequences in schema commerce to service_role;
alter default privileges in schema commerce revoke all on tables from public, anon, authenticated;
alter default privileges in schema commerce grant select, insert, update, delete on tables to service_role;
comment on schema commerce is 'Private backend-only merchant applications, tenants, storefronts, orders, connected accounts, ledger and audit.';
commit;
