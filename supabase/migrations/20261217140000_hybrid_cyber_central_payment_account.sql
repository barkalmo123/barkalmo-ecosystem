-- Link each new Hybrid Cyber collection to the exact central Paystack account used at checkout.
-- Existing rows intentionally remain NULL: they cannot be safely assigned to today's default account.
alter table cyber_private.service_payments
 add column if not exists provider_account_id text
 references billing_private.platform_payment_accounts(account_id);

create index if not exists cyber_service_payments_provider_account_idx
 on cyber_private.service_payments(provider_account_id,created_at desc)
 where provider_account_id is not null;

comment on column cyber_private.service_payments.provider_account_id is
 'Central Barkalmo Paystack account used to initialize this payment; NULL identifies historical payments requiring manual reconciliation.';
