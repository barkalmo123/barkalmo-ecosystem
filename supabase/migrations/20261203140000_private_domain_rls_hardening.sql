-- Private-domain RLS hardening for finance, cyber, commerce and school billing.
-- Backend access remains governed by existing SQL grants:
--   * postgres owns/bypasses RLS for server-side Finance and billing operations.
--   * service_role has BYPASSRLS for Commerce server-side operations.
--   * barkalmo_backend receives an explicit RLS policy only on cyber_private,
--     where it already has schema USAGE and table-level DML grants.
-- anon/authenticated receive no policies and have no schema USAGE on these schemas.
-- Do not FORCE ROW LEVEL SECURITY: trusted owner/service execution must continue.
ALTER TABLE finance.chart_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.company_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.settlement_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.bank_statement_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.bank_statement_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.reconciliation_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.outbox_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.expense_claim_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.expense_claim_settlement_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.company_disbursements ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.company_disbursement_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE cyber_private.service_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE cyber_private.service_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE commerce.order_commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE commerce.order_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE commerce.return_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_private.lms_school_subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_private.lms_school_account_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_private.lms_school_subscription_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_private.lms_school_entitlement_outbox ENABLE ROW LEVEL SECURITY;

-- Cyber's dedicated backend role is not BYPASSRLS; preserve its existing granted
-- operations while denying every other role by default.
CREATE POLICY cyber_service_options_backend_access
 ON cyber_private.service_options
 FOR ALL TO barkalmo_backend
 USING (true) WITH CHECK (true);

CREATE POLICY cyber_service_payments_backend_access
 ON cyber_private.service_payments
 FOR ALL TO barkalmo_backend
 USING (true) WITH CHECK (true);

-- Explicitly document the intended private boundary.
COMMENT ON POLICY cyber_service_options_backend_access ON cyber_private.service_options
 IS 'Trusted Barkalmo backend only; public client roles have no access.';
COMMENT ON POLICY cyber_service_payments_backend_access ON cyber_private.service_payments
 IS 'Trusted Barkalmo backend only; public client roles have no access.';
