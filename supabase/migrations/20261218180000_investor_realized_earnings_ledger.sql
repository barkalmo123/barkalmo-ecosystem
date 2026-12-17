-- Realized borrower-interest allocation foundation.
-- Disabled by default. This records internal allocations only; no payout or transfer.
alter table investor_platform_private.investor_platform_audit_events
  drop constraint if exists investor_platform_audit_events_entity_type_check;
alter table investor_platform_private.investor_platform_audit_events
  add constraint investor_platform_audit_events_entity_type_check
  check (entity_type in ('issuer','opportunity','application','document','due-diligence','investor','policy','loan-application','contribution-evidence','repayment-evidence','due-date-settlement','earnings-batch'));

create table if not exists investor_platform_private.investor_earnings_policies (
  policy_key text primary key default 'default' check (policy_key='default'),
  currency char(3) not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  distribution_share_bps integer not null default 0 check (distribution_share_bps between 0 and 10000),
  minimum_distribution_minor bigint not null default 1 check (minimum_distribution_minor > 0),
  status text not null default 'inactive' check (status in ('inactive','active','suspended')),
  version integer not null default 1 check (version > 0),
  updated_by_account_id text references identity_private.accounts(id) on delete restrict,
  updated_at timestamptz not null default now()
);

insert into investor_platform_private.investor_earnings_policies(policy_key,currency,distribution_share_bps,status)
values('default','KES',0,'inactive')
on conflict(policy_key) do nothing;

create table if not exists investor_platform_private.investor_earnings_batches (
  id uuid primary key default gen_random_uuid(),
  batch_key text not null unique check (length(trim(batch_key)) between 8 and 180),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  period_start timestamptz not null,
  period_end timestamptz not null,
  gross_realized_interest_minor bigint not null check (gross_realized_interest_minor > 0),
  distribution_share_bps integer not null check (distribution_share_bps between 0 and 10000),
  distributable_minor bigint not null check (distributable_minor >= 0),
  policy_version integer not null check (policy_version > 0),
  status text not null default 'draft' check (status in ('draft','pending_approval','approved','posted','rejected')),
  created_by_account_id text not null references identity_private.accounts(id) on delete restrict,
  approved_by_account_id text references identity_private.accounts(id) on delete restrict,
  posted_by_account_id text references identity_private.accounts(id) on delete restrict,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  posted_at timestamptz,
  check (period_end > period_start),
  check ((status in ('approved','posted') and approved_by_account_id is not null and approved_at is not null) or status not in ('approved','posted')),
  check ((status='posted' and posted_by_account_id is not null and posted_at is not null) or status<>'posted'),
  check (approved_by_account_id is null or approved_by_account_id <> created_by_account_id)
);
create index if not exists investor_earnings_batches_status_idx
  on investor_platform_private.investor_earnings_batches(status, created_at desc);

create table if not exists investor_platform_private.investor_earnings_batch_sources (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references investor_platform_private.investor_earnings_batches(id) on delete restrict,
  repayment_id uuid not null unique references investor_platform_private.investor_loan_repayments(id) on delete restrict,
  realized_interest_minor bigint not null check (realized_interest_minor > 0),
  created_at timestamptz not null default now(),
  unique(batch_id, repayment_id)
);
create index if not exists investor_earnings_batch_sources_batch_idx
  on investor_platform_private.investor_earnings_batch_sources(batch_id);

create table if not exists investor_platform_private.investor_earnings_allocations (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references investor_platform_private.investor_earnings_batches(id) on delete restrict,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  principal_days numeric(30,0) not null check (principal_days > 0),
  amount_minor bigint not null check (amount_minor >= 0),
  savings_ledger_id uuid unique references investor_platform_private.investor_savings_ledger(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(batch_id, account_id)
);
create index if not exists investor_earnings_allocations_account_idx
  on investor_platform_private.investor_earnings_allocations(account_id, created_at desc);

alter table investor_platform_private.investor_savings_ledger
  add column if not exists source_earnings_allocation_id uuid unique
  references investor_platform_private.investor_earnings_allocations(id) on delete restrict;
alter table investor_platform_private.investor_savings_ledger
  drop constraint if exists investor_savings_ledger_entry_type_check;
alter table investor_platform_private.investor_savings_ledger
  add constraint investor_savings_ledger_entry_type_check
  check (entry_type in ('contribution','realized_interest','loan_overpayment_credit','withdrawal'));

do $$
declare t text;
begin
  foreach t in array array['investor_earnings_policies','investor_earnings_batches','investor_earnings_batch_sources','investor_earnings_allocations']
  loop
    execute format('alter table investor_platform_private.%I enable row level security',t);
    execute format('alter table investor_platform_private.%I force row level security',t);
    execute format('revoke all on investor_platform_private.%I from public,anon,authenticated,service_role',t);
    execute format('grant select,insert,update,delete on investor_platform_private.%I to barkalmo_backend',t);
    execute format('drop policy if exists barkalmo_backend_access on investor_platform_private.%I',t);
    execute format('create policy barkalmo_backend_access on investor_platform_private.%I for all to barkalmo_backend using (true) with check (true)',t);
  end loop;
end $$;
