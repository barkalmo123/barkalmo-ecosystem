-- Investor credit policy, verified investment evidence and loan request workflow.
-- This migration is intentionally separate and MUST be reviewed before application.
-- No payment, custody, lending disbursement or customer funds movement is enabled.

alter table investor_platform_private.investor_profiles
  add column if not exists verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','rejected')),
  add column if not exists verified_at timestamptz;

create table if not exists investor_platform_private.investor_investments (
  id uuid primary key default gen_random_uuid(),
  account_id text not null references identity_private.accounts(id) on delete restrict,
  source_reference text not null unique check (length(trim(source_reference)) between 3 and 180),
  source_type text not null check (source_type in ('reconciled_bank','reconciled_payment','approved_partner','migration_import')),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  principal_minor bigint not null check (principal_minor > 0),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected')),
  evidence_reference text,
  recorded_by_account_id text references identity_private.accounts(id) on delete set null,
  verified_by_account_id text references identity_private.accounts(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((verification_status='verified' and verified_by_account_id is not null and verified_at is not null) or verification_status<>'verified')
);
create index if not exists investor_platform_investments_account_idx
  on investor_platform_private.investor_investments(account_id,currency,created_at desc)
  where verification_status='verified';

create table if not exists investor_platform_private.investor_credit_policies (
  policy_key text primary key default 'default' check (policy_key='default'),
  plan_id text not null check (length(trim(plan_id)) between 1 and 100),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  minimum_contribution_minor bigint not null check (minimum_contribution_minor > 0),
  maximum_contribution_minor bigint not null check (maximum_contribution_minor >= minimum_contribution_minor),
  loan_percentage_bps integer not null check (loan_percentage_bps between 1 and 50000),
  minimum_loan_minor bigint not null default 0 check (minimum_loan_minor >= 0),
  maximum_loan_minor bigint not null check (maximum_loan_minor > 0),
  loan_interest_rate_bps integer not null default 0 check (loan_interest_rate_bps between 0 and 100000),
  loan_interest_day_count integer not null default 365 check (loan_interest_day_count between 1 and 366),
  minimum_qualifying_investment_minor bigint not null check (minimum_qualifying_investment_minor > 0),
  minimum_investor_days integer not null default 0 check (minimum_investor_days between 0 and 3650),
  status text not null default 'draft' check (status in ('draft','active')),
  version integer not null default 1 check (version > 0),
  created_by_account_id text references identity_private.accounts(id) on delete set null,
  updated_by_account_id text references identity_private.accounts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (minimum_loan_minor <= maximum_loan_minor)
);

create table if not exists investor_platform_private.investor_loan_applications (
  id uuid primary key default gen_random_uuid(),
  account_id text not null references identity_private.accounts(id) on delete restrict,
  request_id text not null check (length(trim(request_id)) between 8 and 160),
  requested_amount_minor bigint not null check (requested_amount_minor > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  purpose text not null check (length(trim(purpose)) between 10 and 2000),
  term_days integer not null check (term_days between 1 and 3650),
  loan_limit_minor_at_request bigint not null check (loan_limit_minor_at_request >= requested_amount_minor),
  policy_version integer not null check (policy_version > 0),
  loan_interest_rate_bps_at_request integer not null default 0 check (loan_interest_rate_bps_at_request between 0 and 100000),
  loan_interest_day_count_at_request integer not null default 365 check (loan_interest_day_count_at_request between 1 and 366),
  eligibility_snapshot jsonb not null check (jsonb_typeof(eligibility_snapshot)='object'),
  status text not null default 'pending_review'
    check (status in ('pending_review','in_review','information_requested','accepted_for_credit_review','declined')),
  reviewed_by_account_id text references identity_private.accounts(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(account_id,request_id),
  check (status not in ('in_review','information_requested','accepted_for_credit_review','declined') or (reviewed_by_account_id is not null and reviewed_at is not null))
);
create index if not exists investor_platform_loan_applications_account_idx
  on investor_platform_private.investor_loan_applications(account_id,created_at desc);
create index if not exists investor_platform_loan_applications_review_idx
  on investor_platform_private.investor_loan_applications(status,created_at);

alter table investor_platform_private.investor_investments enable row level security;
alter table investor_platform_private.investor_investments force row level security;
alter table investor_platform_private.investor_credit_policies enable row level security;
alter table investor_platform_private.investor_credit_policies force row level security;
alter table investor_platform_private.investor_loan_applications enable row level security;
alter table investor_platform_private.investor_loan_applications force row level security;

revoke all on investor_platform_private.investor_investments from public,anon,authenticated,service_role;
revoke all on investor_platform_private.investor_credit_policies from public,anon,authenticated,service_role;
revoke all on investor_platform_private.investor_loan_applications from public,anon,authenticated,service_role;
grant select,insert,update,delete on investor_platform_private.investor_investments to barkalmo_backend;
grant select,insert,update,delete on investor_platform_private.investor_credit_policies to barkalmo_backend;
grant select,insert,update,delete on investor_platform_private.investor_loan_applications to barkalmo_backend;

drop policy if exists barkalmo_backend_access on investor_platform_private.investor_investments;
create policy barkalmo_backend_access on investor_platform_private.investor_investments for all to barkalmo_backend using (true) with check (true);
drop policy if exists barkalmo_backend_access on investor_platform_private.investor_credit_policies;
create policy barkalmo_backend_access on investor_platform_private.investor_credit_policies for all to barkalmo_backend using (true) with check (true);
drop policy if exists barkalmo_backend_access on investor_platform_private.investor_loan_applications;
create policy barkalmo_backend_access on investor_platform_private.investor_loan_applications for all to barkalmo_backend using (true) with check (true);
