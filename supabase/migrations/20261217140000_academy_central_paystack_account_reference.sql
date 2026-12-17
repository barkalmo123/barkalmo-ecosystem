-- Pin each new Academy payment to the exact central provider account used at checkout.
-- Existing rows remain NULL and are not silently verified against a newly selected default.
alter table academy_private.billing_payments
  add column if not exists provider_account_id text
  references billing_private.platform_payment_accounts(account_id) on delete restrict;

create index if not exists academy_billing_payments_provider_account_idx
  on academy_private.billing_payments(provider_account_id,created_at desc)
  where provider_account_id is not null;
