-- Supports one atomic, idempotent internal ledger posting per verified evidence record.
-- This does not call payment providers or move funds.
alter table investor_platform_private.investor_loan_repayments
  add column if not exists source_evidence_id uuid
  references investor_platform_private.investor_repayment_evidence(id) on delete restrict;
create unique index if not exists investor_loan_repayments_source_evidence_uidx
  on investor_platform_private.investor_loan_repayments(source_evidence_id)
  where source_evidence_id is not null;
alter table investor_platform_private.investor_repayment_evidence
  add column if not exists ledger_posted_at timestamptz,
  add column if not exists ledger_posted_by_account_id text
  references identity_private.accounts(id) on delete restrict;
alter table investor_platform_private.investor_repayment_evidence
  add constraint investor_repayment_evidence_ledger_posting_state_check
  check ((ledger_posted_at is null and ledger_posted_by_account_id is null) or
         (ledger_posted_at is not null and ledger_posted_by_account_id is not null and status='verified'));
