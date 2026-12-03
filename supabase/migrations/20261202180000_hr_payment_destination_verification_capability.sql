-- PROPOSAL ONLY: review and apply with the HR capability catalog migration.
BEGIN;
INSERT INTO access_private.capability_catalog(capability_key,label,category,assignable)
VALUES ('hr:payment-destinations:verify','Review employee payout destination identity and approve vault verification','hr',true)
ON CONFLICT(capability_key) DO UPDATE SET label=EXCLUDED.label,category=EXCLUDED.category,assignable=EXCLUDED.assignable;
COMMIT;
-- Assign only to specifically authorized HR verification staff.
-- This capability does not permit payroll approval, disbursement authorization or payment execution.
