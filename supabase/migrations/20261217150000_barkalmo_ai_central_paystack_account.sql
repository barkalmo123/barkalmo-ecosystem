-- Pin Barkalmo AI subscription charges, saved-card authorizations and renewals
-- to the exact central Paystack account that created each provider authorization.
-- Historical rows remain NULL and are deliberately not backfilled to the current default.
alter table ai_billing_private.subscription_checkouts
 add column if not exists provider_account_id text
 references billing_private.platform_payment_accounts(account_id);

alter table ai_billing_private.card_authorizations
 add column if not exists provider_account_id text
 references billing_private.platform_payment_accounts(account_id);

alter table ai_billing_private.subscription_renewal_attempts
 add column if not exists provider_account_id text
 references billing_private.platform_payment_accounts(account_id);

-- The same card signature may have distinct Paystack authorizations under
-- different Barkalmo collection accounts; keep those credentials isolated.
alter table ai_billing_private.card_authorizations
 drop constraint if exists card_authorizations_account_id_signature_hash_key;
alter table ai_billing_private.card_authorizations
 add constraint card_authorizations_account_provider_signature_key
 unique(account_id,provider_account_id,signature_hash);

create index if not exists ai_subscription_checkouts_provider_account
 on ai_billing_private.subscription_checkouts(provider_account_id,created_at desc)
 where provider_account_id is not null;

create index if not exists ai_card_authorizations_provider_account
 on ai_billing_private.card_authorizations(provider_account_id,account_id,status)
 where provider_account_id is not null;

create index if not exists ai_subscription_renewal_provider_account
 on ai_billing_private.subscription_renewal_attempts(provider_account_id,created_at desc)
 where provider_account_id is not null;

comment on column ai_billing_private.subscription_checkouts.provider_account_id is
 'Central Paystack account used for this checkout; NULL identifies historical records requiring reconciliation.';
comment on column ai_billing_private.card_authorizations.provider_account_id is
 'Central Paystack account that issued this reusable authorization; NULL authorizations cannot be charged automatically.';
comment on column ai_billing_private.subscription_renewal_attempts.provider_account_id is
 'Central Paystack account pinned to this renewal attempt; NULL attempts cannot be verified or charged automatically.';
