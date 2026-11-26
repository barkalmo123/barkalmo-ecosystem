BEGIN;
DELETE FROM bfhms.role_permissions
WHERE role='finance' AND permission='contributions.campaigns.manage';
COMMIT;
