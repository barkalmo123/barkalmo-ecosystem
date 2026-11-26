alter table commerce.merchant_payment_attempts add column if not exists callback_token_hash text;
create index if not exists merchant_payment_attempt_callback_token_idx
 on commerce.merchant_payment_attempts(provider_checkout_request_id,callback_token_hash)
 where callback_token_hash is not null;