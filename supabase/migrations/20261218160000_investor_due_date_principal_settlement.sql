-- Dual-control contractual due-date settlement of reserved investor principal.
-- Depends on 20261218120000 (loan/hold/savings tables).
create table if not exists investor_platform_private.investor_due_date_settlements (
 id uuid primary key default gen_random_uuid(),
 loan_id uuid not null references investor_platform_private.investor_loans(id) on delete restrict,
 account_id text not null references identity_private.accounts(id) on delete restrict,
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 idempotency_key text not null unique check(length(trim(idempotency_key)) between 8 and 180),
 held_principal_minor bigint not null check(held_principal_minor > 0),
 applied_to_principal_minor bigint not null check(applied_to_principal_minor >= 0),
 released_to_savings_minor bigint not null check(released_to_savings_minor >= 0),
 status text not null default 'pending_approval' check(status in ('pending_approval','settled','rejected')),
 requested_by_account_id text not null references identity_private.accounts(id) on delete restrict,
 approved_by_account_id text references identity_private.accounts(id) on delete restrict,
 requested_at timestamptz not null default now(),
 settled_at timestamptz,
 check(held_principal_minor=applied_to_principal_minor+released_to_savings_minor),
 check((status='settled' and approved_by_account_id is not null and settled_at is not null) or (status<>'settled' and settled_at is null))
);
create unique index if not exists investor_due_date_settlement_active_loan_uidx
 on investor_platform_private.investor_due_date_settlements(loan_id)
 where status in ('pending_approval','settled');
alter table investor_platform_private.investor_savings_ledger
 add column if not exists source_due_date_settlement_id uuid
 references investor_platform_private.investor_due_date_settlements(id) on delete restrict;
alter table investor_platform_private.investor_savings_ledger
 drop constraint if exists investor_savings_ledger_check;
alter table investor_platform_private.investor_savings_ledger
 drop constraint if exists investor_savings_ledger_entry_type_check;
alter table investor_platform_private.investor_savings_ledger
 add constraint investor_savings_ledger_entry_type_check check(entry_type in ('contribution','realized_interest','loan_overpayment_credit','withdrawal','principal_hold_release'));
alter table investor_platform_private.investor_savings_ledger
 add constraint investor_savings_ledger_source_check
 check (
  (entry_type='loan_overpayment_credit' and source_repayment_id is not null and source_due_date_settlement_id is null)
  or (entry_type='principal_hold_release' and source_due_date_settlement_id is not null and source_repayment_id is null)
  or (entry_type in ('contribution','realized_interest','withdrawal') and source_repayment_id is null and source_due_date_settlement_id is null)
 );
alter table investor_platform_private.investor_due_date_settlements enable row level security;
alter table investor_platform_private.investor_due_date_settlements force row level security;
revoke all on investor_platform_private.investor_due_date_settlements from public,anon,authenticated,service_role;
grant select,insert,update,delete on investor_platform_private.investor_due_date_settlements to barkalmo_backend;
drop policy if exists barkalmo_backend_access on investor_platform_private.investor_due_date_settlements;
create policy barkalmo_backend_access on investor_platform_private.investor_due_date_settlements for all to barkalmo_backend using(true) with check(true);