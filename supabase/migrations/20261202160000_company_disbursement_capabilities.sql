-- PROPOSAL ONLY: apply with the reviewed central finance schema migration.
BEGIN;
INSERT INTO access_private.capability_catalog(capability_key,description)
VALUES
 ('finance:disbursements:read','Read company and employee disbursement register'),
 ('finance:disbursements:request','Prepare employee and company disbursement requests'),
 ('finance:disbursements:authorize','Final Super Admin authorization for company disbursements')
ON CONFLICT(capability_key) DO UPDATE SET description=EXCLUDED.description;
COMMIT;
-- Assign finance:disbursements:authorize only to the Super Admin role.
-- Department managers and HR/Finance preparers must never receive this capability.
