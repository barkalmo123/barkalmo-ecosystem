alter table commerce.merchant_payment_accounts add column if not exists transaction_type text not null default 'CustomerPayBillOnline';
alter table commerce.merchant_payment_accounts add constraint merchant_payment_transaction_type_check
 check(transaction_type in ('CustomerPayBillOnline','CustomerBuyGoodsOnline')) not valid;
alter table commerce.merchant_payment_accounts validate constraint merchant_payment_transaction_type_check;