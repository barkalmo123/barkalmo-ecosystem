-- BFHMS v1.8.1: secure administrator password login and account bootstrap.
BEGIN;
ALTER TABLE user_accounts ADD COLUMN IF NOT EXISTS password_hash TEXT;
CREATE INDEX IF NOT EXISTS idx_user_accounts_role_active ON user_accounts(role,is_active);
COMMIT;
