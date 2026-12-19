-- Register Connect as a first-party Barkalmo Account Centre product.
-- Careers is included because the broker source already defines its client configuration.
alter table identity_private.product_sso_authorization_codes
  drop constraint if exists product_sso_authorization_codes_product_id_check;

alter table identity_private.product_sso_authorization_codes
  add constraint product_sso_authorization_codes_product_id_check
  check (product_id in ('community-hub', 'lms-school', 'code-studio', 'careers', 'connect'));
