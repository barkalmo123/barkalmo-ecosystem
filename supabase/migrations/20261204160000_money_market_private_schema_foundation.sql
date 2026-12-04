-- Money Market operational schema foundation.
-- This migration is intentionally not applied to the shared production project
-- until backup/restore, deployed-role and financial reconciliation gates pass.
-- Money Market uses its own ledger; do not post these transactions to Commerce.

create schema if not exists money_market_private;
revoke all on schema money_market_private from public, anon, authenticated, service_role;
grant usage on schema money_market_private to barkalmo_backend;

create table if not exists money_market_private.investor_profiles (
  account_id text primary key references identity_private.accounts(id) on delete restrict,
  legacy_user_id bigint unique,
  client_number text unique,
  referral_code text unique,
  referred_by_account_id text references identity_private.accounts(id) on delete set null,
  profile_status text not null default 'active' check (profile_status in ('active','restricted','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists money_market_private.investment_plans (
  plan_code text primary key,
  name text not null,
  currency char(3) not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  minimum_investment_minor bigint not null check (minimum_investment_minor > 0),
  maximum_investment_minor bigint check (maximum_investment_minor is null or maximum_investment_minor >= minimum_investment_minor),
  daily_withdrawal_limit_minor bigint not null check (daily_withdrawal_limit_minor >= 0),
  activation_delay interval not null default interval '3 days' check (activation_delay >= interval '0 seconds'),
  active boolean not null default false,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists money_market_private.fund_index_snapshots (
  id uuid primary key default gen_random_uuid(),
  index_value numeric(24,10) not null check (index_value > 0),
  effective_at timestamptz not null,
  source text not null,
  created_by_account_id text references identity_private.accounts(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(effective_at, source)
);
create index if not exists money_market_fund_index_effective_idx
  on money_market_private.fund_index_snapshots(effective_at desc);

create table if not exists money_market_private.investments (
  id uuid primary key default gen_random_uuid(),
  account_id text not null references money_market_private.investor_profiles(account_id) on delete restrict,
  plan_code text not null references money_market_private.investment_plans(plan_code) on delete restrict,
  principal_minor bigint not null check (principal_minor > 0),
  currency char(3) not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  paystack_reference text unique,
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','failed','reversed')),
  paid_at timestamptz,
  activated_at timestamptz,
  fund_index_at_purchase numeric(24,10) check (fund_index_at_purchase is null or fund_index_at_purchase > 0),
  units_purchased numeric(30,12) check (units_purchased is null or units_purchased > 0),
  withdrawn_minor bigint not null default 0 check (withdrawn_minor >= 0),
  daily_reservation_day date,
  daily_reserved_minor bigint not null default 0 check (daily_reserved_minor >= 0),
  source_legacy_id bigint unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((payment_status <> 'paid') or (paid_at is not null and fund_index_at_purchase is not null and units_purchased is not null)),
  unique(id, account_id)
);
create index if not exists money_market_investments_account_idx
  on money_market_private.investments(account_id, created_at desc);
create index if not exists money_market_investments_paid_idx
  on money_market_private.investments(payment_status, activated_at);

create table if not exists money_market_private.withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  account_id text not null references money_market_private.investor_profiles(account_id) on delete restrict,
  investment_id uuid not null,
  amount_minor bigint not null check (amount_minor >= 10000),
  currency char(3) not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'pending' check (status in ('pending','approved','processing','paid','rejected','cancelled','failed','reversed')),
  idempotency_key text not null unique,
  payout_provider text check (payout_provider is null or payout_provider in ('mpesa_b2c','bank_transfer','manual')),
  payout_reference text,
  requested_at timestamptz not null default now(),
  approved_by_account_id text references identity_private.accounts(id) on delete set null,
  approved_at timestamptz,
  paid_at timestamptz,
  failure_code text,
  failure_note text,
  source_legacy_id bigint unique,
  foreign key (investment_id, account_id) references money_market_private.investments(id, account_id) on delete restrict,
  check (status <> 'paid' or (paid_at is not null and payout_reference is not null)),
  check (status not in ('approved','processing') or (approved_by_account_id is not null and approved_at is not null))
);
create unique index if not exists money_market_withdrawal_payout_reference_unique
  on money_market_private.withdrawal_requests(payout_provider, payout_reference)
  where payout_reference is not null;
create index if not exists money_market_withdrawal_account_idx
  on money_market_private.withdrawal_requests(account_id, requested_at desc);
create index if not exists money_market_withdrawal_status_idx
  on money_market_private.withdrawal_requests(status, requested_at);

create table if not exists money_market_private.provider_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('paystack','mpesa')),
  provider_event_id text not null,
  event_type text not null,
  payload_sha256 char(64) not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  signature_verified boolean not null default false,
  processing_status text not null default 'received' check (processing_status in ('received','verified','processed','ignored','failed')),
  investment_id uuid references money_market_private.investments(id) on delete restrict,
  received_at timestamptz not null default now(),
  verified_at timestamptz,
  processed_at timestamptz,
  failure_code text,
  unique(provider, provider_event_id),
  check (processing_status not in ('verified','processed') or (signature_verified and verified_at is not null)),
  check (processing_status <> 'processed' or processed_at is not null)
);
create index if not exists money_market_provider_events_status_idx
  on money_market_private.provider_events(processing_status, received_at);

create table if not exists money_market_private.ledger_accounts (
  account_code text primary key,
  account_type text not null check (account_type in ('asset','liability','equity','income','expense')),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  owner_account_id text references identity_private.accounts(id) on delete restrict,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists money_market_private.journals (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  event_type text not null,
  source_reference text not null,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  total_minor bigint not null check (total_minor > 0),
  fingerprint char(64) not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  unique(event_type, source_reference)
);

create table if not exists money_market_private.journal_entries (
  id uuid primary key default gen_random_uuid(),
  journal_id uuid not null references money_market_private.journals(id) on delete restrict,
  line_number integer not null check (line_number > 0),
  account_code text not null references money_market_private.ledger_accounts(account_code) on delete restrict,
  side text not null check (side in ('debit','credit')),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  unique(journal_id, line_number)
);
create index if not exists money_market_journal_entries_journal_idx
  on money_market_private.journal_entries(journal_id, line_number);

-- Deferred checks allow the journal header and all entries to be inserted in
-- one transaction while still preventing an unbalanced journal from committing.
create or replace function money_market_private.assert_journal_balanced()
returns trigger
language plpgsql
set search_path = pg_catalog, money_market_private
as $$
declare
  v_journal_id uuid;
  v_total bigint;
  v_count bigint;
  v_debits numeric;
  v_credits numeric;
  v_invalid_currency_count bigint;
begin
  if tg_table_name = 'journals' then
    v_journal_id := new.id;
  else
    v_journal_id := new.journal_id;
  end if;

  select j.total_minor,
         count(e.id),
         coalesce(sum(e.amount_minor) filter (where e.side = 'debit'), 0),
         coalesce(sum(e.amount_minor) filter (where e.side = 'credit'), 0),
         count(e.id) filter (where e.currency <> j.currency or a.currency <> j.currency)
    into v_total, v_count, v_debits, v_credits, v_invalid_currency_count
    from money_market_private.journals j
    left join money_market_private.journal_entries e on e.journal_id = j.id
    left join money_market_private.ledger_accounts a on a.account_code = e.account_code
   where j.id = v_journal_id
   group by j.id, j.total_minor, j.currency;

  if not found then
    return null;
  end if;

  if v_count < 2 or v_debits = 0 or v_credits = 0
     or v_debits <> v_credits or v_debits <> v_total
     or coalesce(v_invalid_currency_count, 0) <> 0 then
    raise exception 'Money Market journal % is not balanced', v_journal_id
      using errcode = '23514';
  end if;
  return null;
end;
$$;

create constraint trigger money_market_journal_header_balanced
  after insert on money_market_private.journals
  deferrable initially deferred
  for each row execute function money_market_private.assert_journal_balanced();

create constraint trigger money_market_journal_entries_balanced
  after insert on money_market_private.journal_entries
  deferrable initially deferred
  for each row execute function money_market_private.assert_journal_balanced();

create table if not exists money_market_private.assisted_access_grants (
  id uuid primary key default gen_random_uuid(),
  investor_account_id text not null references money_market_private.investor_profiles(account_id) on delete restrict,
  helper_account_id text not null references identity_private.accounts(id) on delete restrict,
  granted_by_account_id text not null references identity_private.accounts(id) on delete restrict,
  scopes text[] not null check (cardinality(scopes) > 0),
  consented_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > consented_at),
  check (revoked_at is null or revoked_at >= consented_at),
  check (helper_account_id <> investor_account_id)
);
create index if not exists money_market_assisted_grants_active_idx
  on money_market_private.assisted_access_grants(investor_account_id, expires_at)
  where revoked_at is null;

create table if not exists money_market_private.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_account_id text references identity_private.accounts(id) on delete set null,
  subject_account_id text references identity_private.accounts(id) on delete set null,
  event_type text not null,
  source_reference text,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz not null default now()
);
create index if not exists money_market_audit_subject_idx
  on money_market_private.audit_events(subject_account_id, created_at desc);

-- Private backend access only. The Render connection role must be verified
-- against this exact role before any production schema application.
do $$
declare
  t text;
begin
  foreach t in array array[
    'investor_profiles','investment_plans','fund_index_snapshots','investments',
    'withdrawal_requests','provider_events','ledger_accounts','journals',
    'journal_entries','assisted_access_grants','audit_events'
  ] loop
    execute format('alter table money_market_private.%I enable row level security', t);
    execute format('alter table money_market_private.%I force row level security', t);
    execute format('revoke all on money_market_private.%I from public, anon, authenticated, service_role', t);
    execute format('grant all privileges on money_market_private.%I to barkalmo_backend', t);
    execute format(
      'create policy backend_full_access on money_market_private.%I for all to barkalmo_backend using (true) with check (true)',
      t
    );
  end loop;
end;
$$;

revoke update, delete, truncate on money_market_private.ledger_accounts from barkalmo_backend;
revoke update, delete, truncate on money_market_private.journals from barkalmo_backend;
revoke update, delete, truncate on money_market_private.journal_entries from barkalmo_backend;
revoke update, delete, truncate on money_market_private.audit_events from barkalmo_backend;
revoke update, delete, truncate on money_market_private.fund_index_snapshots from barkalmo_backend;
revoke all on function money_market_private.assert_journal_balanced() from public, anon, authenticated, service_role;
grant execute on function money_market_private.assert_journal_balanced() to barkalmo_backend;
alter default privileges in schema money_market_private revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema money_market_private grant all on tables to barkalmo_backend;
