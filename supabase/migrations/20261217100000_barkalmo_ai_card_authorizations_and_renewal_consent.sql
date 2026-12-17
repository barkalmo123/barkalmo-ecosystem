-- Secure reusable card authorization storage and explicit recurring-renewal consent.
-- This migration is additive; it does not enable automatic charges or store raw card data.
alter table ai_billing_private.subscription_checkouts
  add column if not exists customer_email text,
  add column if not exists save_card_for_renewal boolean not null default false,
  add column if not exists renewal_consent_version text,
  add column if not exists renewal_consent_at timestamptz;

create table if not exists ai_billing_private.card_authorizations (
  authorization_id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider = 'paystack'),
  authorization_ciphertext text not null,
  authorization_iv text not null,
  authorization_tag text not null,
  key_version integer not null check (key_version > 0),
  signature_hash text not null,
  card_type text,
  last4 text,
  exp_month text,
  exp_year text,
  bank text,
  country_code text,
  reusable boolean not null check (reusable = true),
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(account_id, signature_hash)
);
create index if not exists ai_card_authorizations_account
  on ai_billing_private.card_authorizations(account_id, status, created_at desc);

create table if not exists ai_billing_private.recurring_renewal_consents (
  subscription_id uuid primary key references ai_billing_private.account_subscriptions(subscription_id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  authorization_id uuid not null references ai_billing_private.card_authorizations(authorization_id),
  consent_version text not null,
  consented_at timestamptz not null,
  revoked_at timestamptz,
  status text not null check (status in ('active','revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_recurring_renewal_consents_due
  on ai_billing_private.recurring_renewal_consents(status, subscription_id)
  where status = 'active';

alter table ai_billing_private.card_authorizations enable row level security;
alter table ai_billing_private.recurring_renewal_consents enable row level security;
revoke all on ai_billing_private.card_authorizations, ai_billing_private.recurring_renewal_consents from anon, authenticated;
grant select, insert, update, delete on ai_billing_private.card_authorizations, ai_billing_private.recurring_renewal_consents to service_role;
