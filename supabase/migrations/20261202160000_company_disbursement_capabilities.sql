-- PROPOSAL ONLY: apply with the reviewed central finance schema migration.
BEGIN;
INSERT INTO access_private.capability_catalog(capability_key,label,category,assignable)
VALUES
 ('finance:disbursements:read','Read company and employee disbursement register','finance',true),
 ('finance:disbursements:request','Prepare employee and company disbursement requests','finance',true),
 ('finance:disbursements:authorize','Final Super Admin authorization for company disbursements','finance',true)
ON CONFLICT(capability_key) DO UPDATE SET label=EXCLUDED.label,category=EXCLUDED.category,assignable=EXCLUDED.assignable;
COMMIT;
-- Assign finance:disbursements:authorize only to the Super Admin role.
-- Department managers and HR/Finance preparers must never receive this capability.
