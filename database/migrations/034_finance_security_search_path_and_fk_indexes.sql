-- Finance security hardening: pin trigger-function resolution to trusted pg_catalog
-- and index both foreign-key columns that were flagged by the Supabase advisor.
-- No data is changed and no payment or payroll action is initiated.
BEGIN;

ALTER FUNCTION finance.assert_journal_balanced(uuid) SET search_path = pg_catalog;
ALTER FUNCTION finance.check_journal_integrity_trigger() SET search_path = pg_catalog;
ALTER FUNCTION finance.guard_posted_journal_mutation() SET search_path = pg_catalog;
ALTER FUNCTION finance.guard_approval_decision() SET search_path = pg_catalog;
ALTER FUNCTION finance.reject_audit_mutation() SET search_path = pg_catalog;
ALTER FUNCTION finance.guard_accounting_period_overlap() SET search_path = pg_catalog;
ALTER FUNCTION finance.guard_journal_accounting_period() SET search_path = pg_catalog;
ALTER FUNCTION finance.guard_expense_claim_settlement() SET search_path = pg_catalog;
ALTER FUNCTION finance.reject_expense_settlement_event_mutation() SET search_path = pg_catalog;
ALTER FUNCTION finance.guard_company_disbursement() SET search_path = pg_catalog;
ALTER FUNCTION finance.reject_company_disbursement_event_mutation() SET search_path = pg_catalog;

CREATE INDEX IF NOT EXISTS finance_chart_accounts_parent_account_idx
 ON finance.chart_accounts(parent_account_id)
 WHERE parent_account_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS finance_expense_settlements_approval_request_idx
 ON finance.expense_claim_settlements(approval_request_id);

COMMIT;
