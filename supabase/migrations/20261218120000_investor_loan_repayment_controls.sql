-- Loan-linked savings-principal holds and explicit overpayment allocation.
-- Depends on investor_credit_policy_and_loan_requests (20261218110000).
-- No payment execution, disbursement, custody or automated bank debit is enabled.

create table if not exists investor_platform_private.investor_loans (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references investor_platform_private.investor_loan_applications(id) on delete restrict,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  original_principal_minor bigint not null check (original_principal_minor > 0),
  outstanding_principal_minor bigint not null check (outstanding_principal_minor >= 0),
  outstanding_interest_minor bigint not null default 0 check (outstanding_interest_minor >= 0),
  annual_interest_rate_bps integer not null default 0 check (annual_interest_rate_bps between 0 and 100000),
  day_count_basis integer not null default 365 check (day_count_basis between 1 and 366),
  agreement_due_at timestamptz,
  last_interest_accrued_at timestamptz not null default now(),
  total_interest_accrued_minor bigint not null default 0 check (total_interest_accrued_minor >= 0),
  status text not null default 'active' check (status in ('active','settled','defaulted','cancelled')),
  opened_at timestamptz not null default now(),
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (outstanding_principal_minor <= original_principal_minor),
  check (agreement_due_at is null or agreement_due_at > opened_at),
  check ((status='settled' and outstanding_principal_minor=0 and outstanding_interest_minor=0 and settled_at is not null) or status<>'settled')
);
create index if not exists investor_platform_loans_account_idx
  on investor_platform_private.investor_loans(account_id,status,created_at desc);

create table if not exists investor_platform_private.investor_principal_holds (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references investor_platform_private.investor_loans(id) on delete restrict,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  held_principal_minor bigint not null check (held_principal_minor > 0),
  status text not null default 'active' check (status in ('active','released')),
  reason text not null default 'loan_outstanding',
  hold_until timestamptz,
  created_at timestamptz not null default now(),
  released_at timestamptz,
  check ((status='released' and released_at is not null) or (status='active' and released_at is null))
);
create index if not exists investor_platform_principal_holds_account_idx
  on investor_platform_private.investor_principal_holds(account_id,currency,status);

create table if not exists investor_platform_private.investor_loan_installments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references investor_platform_private.investor_loans(id) on delete restrict,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  installment_number integer not null check (installment_number > 0),
  due_at timestamptz not null,
  principal_due_minor bigint not null default 0 check (principal_due_minor >= 0),
  interest_due_minor bigint not null default 0 check (interest_due_minor >= 0),
  total_due_minor bigint not null check (total_due_minor > 0),
  status text not null default 'scheduled' check (status in ('scheduled','paid','overdue','cancelled')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(loan_id,installment_number),
  check (total_due_minor=principal_due_minor+interest_due_minor),
  check ((status='paid' and paid_at is not null) or status<>'paid')
);
create index if not exists investor_platform_installments_account_due_idx
  on investor_platform_private.investor_loan_installments(account_id,due_at,status);

create table if not exists investor_platform_private.investor_loan_repayments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references investor_platform_private.investor_loans(id) on delete restrict,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  idempotency_key text not null check (length(trim(idempotency_key)) between 8 and 180),
  received_amount_minor bigint not null check (received_amount_minor > 0),
  applied_to_loan_minor bigint not null check (applied_to_loan_minor > 0),
  applied_to_principal_minor bigint not null default 0 check (applied_to_principal_minor >= 0),
  applied_to_interest_minor bigint not null default 0 check (applied_to_interest_minor >= 0),
  savings_credit_minor bigint not null default 0 check (savings_credit_minor >= 0),
  overpayment_consent boolean not null default false,
  consent_recorded_at timestamptz,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  source_reference text,
  recorded_at timestamptz not null default now(),
  unique(account_id,idempotency_key),
  check (received_amount_minor=applied_to_loan_minor+savings_credit_minor),
  check (applied_to_loan_minor=applied_to_principal_minor+applied_to_interest_minor),
  check ((savings_credit_minor=0) or (overpayment_consent and consent_recorded_at is not null))
);
create index if not exists investor_platform_repayments_loan_idx
  on investor_platform_private.investor_loan_repayments(loan_id,recorded_at desc);

create table if not exists investor_platform_private.investor_savings_ledger (
  id uuid primary key default gen_random_uuid(),
  account_id text not null references identity_private.accounts(id) on delete restrict,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  entry_type text not null check (entry_type in ('contribution','realized_interest','loan_overpayment_credit','withdrawal')),
  amount_minor bigint not null check (amount_minor > 0),
  source_repayment_id uuid references investor_platform_private.investor_loan_repayments(id) on delete restrict,
  idempotency_key text not null unique check (length(trim(idempotency_key)) between 8 and 180),
  created_at timestamptz not null default now(),
  check ((entry_type='loan_overpayment_credit' and source_repayment_id is not null) or entry_type<>'loan_overpayment_credit')
);
create index if not exists investor_platform_savings_ledger_account_idx
  on investor_platform_private.investor_savings_ledger(account_id,currency,created_at desc);

do $$
declare t text;
begin
  foreach t in array array['investor_loans','investor_principal_holds','investor_loan_installments','investor_loan_repayments','investor_savings_ledger']
  loop
    execute format('alter table investor_platform_private.%I enable row level security',t);
    execute format('alter table investor_platform_private.%I force row level security',t);
    execute format('revoke all on investor_platform_private.%I from public,anon,authenticated,service_role',t);
    execute format('grant select,insert,update,delete on investor_platform_private.%I to barkalmo_backend',t);
    execute format('drop policy if exists barkalmo_backend_access on investor_platform_private.%I',t);
    execute format('create policy barkalmo_backend_access on investor_platform_private.%I for all to barkalmo_backend using (true) with check (true)',t);
  end loop;
end $$;
