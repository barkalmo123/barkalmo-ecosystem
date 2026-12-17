-- Repayment evidence is submitted and reviewed separately from the authoritative loan ledger.
-- This migration creates no payment-provider integration and moves no funds.
create table if not exists investor_platform_private.investor_repayment_evidence (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references investor_platform_private.investor_loans(id) on delete restrict,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  idempotency_key text not null check (length(trim(idempotency_key)) between 8 and 180),
  external_reference text not null check (length(trim(external_reference)) between 4 and 180),
  evidence_reference text not null check (length(trim(evidence_reference)) between 8 and 500),
  received_amount_minor bigint not null check (received_amount_minor > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  overpayment_consent boolean not null default false,
  status text not null default 'pending_reconciliation'
    check (status in ('pending_reconciliation','verified','rejected','information_requested')),
  reviewer_account_id text references identity_private.accounts(id) on delete restrict,
  reviewer_note text,
  reviewed_at timestamptz,
  verified_external_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(account_id,idempotency_key),
  unique(currency,external_reference),
  check ((status in ('verified','rejected','information_requested') and reviewer_account_id is not null and reviewed_at is not null) or status='pending_reconciliation'),
  check ((status='verified' and verified_external_reference=external_reference) or status<>'verified')
);
create index if not exists investor_repayment_evidence_account_idx
  on investor_platform_private.investor_repayment_evidence(account_id,created_at desc);
create index if not exists investor_repayment_evidence_review_idx
  on investor_platform_private.investor_repayment_evidence(status,created_at asc);
alter table investor_platform_private.investor_repayment_evidence enable row level security;
alter table investor_platform_private.investor_repayment_evidence force row level security;
revoke all on investor_platform_private.investor_repayment_evidence from public,anon,authenticated,service_role;
grant select,insert,update,delete on investor_platform_private.investor_repayment_evidence to barkalmo_backend;
drop policy if exists barkalmo_backend_access on investor_platform_private.investor_repayment_evidence;
create policy barkalmo_backend_access on investor_platform_private.investor_repayment_evidence
  for all to barkalmo_backend using (true) with check (true);
