-- Incremental investor contribution evidence and trusted reconciliation.
-- Each independently reconciled contribution becomes its own verified principal record.
-- This is evidence intake only: no payment initiation, custody or transfer is performed.
create table if not exists investor_platform_private.investor_contribution_evidence (
 id uuid primary key default gen_random_uuid(),
 account_id text not null references identity_private.accounts(id) on delete restrict,
 idempotency_key text not null check(length(trim(idempotency_key)) between 8 and 180),
 source_reference text not null unique check(length(trim(source_reference)) between 4 and 180),
 evidence_reference text not null check(length(trim(evidence_reference)) between 8 and 500),
 amount_minor bigint not null check(amount_minor > 0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null default 'pending_reconciliation'
   check(status in ('pending_reconciliation','verified','rejected','information_requested')),
 reviewer_account_id text references identity_private.accounts(id) on delete restrict,
 reviewer_note text,
 reviewed_at timestamptz,
 verified_investment_id uuid unique references investor_platform_private.investor_investments(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(account_id,idempotency_key),
 check((status='verified' and reviewer_account_id is not null and reviewed_at is not null and verified_investment_id is not null)
   or (status<>'verified' and verified_investment_id is null))
);
create index if not exists investor_contribution_evidence_account_idx
 on investor_platform_private.investor_contribution_evidence(account_id,created_at desc);
create index if not exists investor_contribution_evidence_review_idx
 on investor_platform_private.investor_contribution_evidence(status,created_at asc);
alter table investor_platform_private.investor_contribution_evidence enable row level security;
alter table investor_platform_private.investor_contribution_evidence force row level security;
revoke all on investor_platform_private.investor_contribution_evidence from public,anon,authenticated,service_role;
grant select,insert,update,delete on investor_platform_private.investor_contribution_evidence to barkalmo_backend;
drop policy if exists barkalmo_backend_access on investor_platform_private.investor_contribution_evidence;
create policy barkalmo_backend_access on investor_platform_private.investor_contribution_evidence
 for all to barkalmo_backend using(true) with check(true);