-- Add Code Studio as a first-party Barkalmo Account Centre client.
-- Existing Community Hub and LMS registrations remain unchanged.
ALTER TABLE identity_private.product_sso_authorization_codes
  DROP CONSTRAINT IF EXISTS product_sso_authorization_codes_product_id_check;

ALTER TABLE identity_private.product_sso_authorization_codes
  ADD CONSTRAINT product_sso_authorization_codes_product_id_check
  CHECK (product_id IN ('community-hub', 'lms-school', 'code-studio'));
