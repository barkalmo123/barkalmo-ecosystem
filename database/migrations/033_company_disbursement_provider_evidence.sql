-- PROPOSAL ONLY. Apply after reviewed migration 032.
BEGIN;
ALTER TABLE finance.company_disbursements
 ADD COLUMN provider_event_id text,
 ADD COLUMN provider_verified_at timestamptz,
 ADD COLUMN provider_paid_at timestamptz;
CREATE UNIQUE INDEX finance_company_disbursement_provider_event_uq
 ON finance.company_disbursements(provider,provider_event_id)
 WHERE provider_event_id IS NOT NULL;
COMMIT;
