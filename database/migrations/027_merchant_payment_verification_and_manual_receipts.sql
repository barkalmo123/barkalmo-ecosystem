alter table commerce.merchant_payment_accounts
 add column if not exists verification_reference text,
 add column if not exists verification_notes text,
 add column if not exists verified_by_account_id text;

create table if not exists commerce.manual_payment_submissions(
 payment_submission_id text primary key,
 tenant_id text not null references commerce.merchant_tenants(tenant_id),
 order_id text not null,
 customer_account_id text not null,
 payment_account_id text not null,
 provider_reference text not null,
 amount_minor bigint not null check(amount_minor>0),
 currency character(3) not null,
 status text not null default 'pending' check(status in ('pending','accepted','rejected')),
 customer_note text,
 review_note text,
 reviewed_by_account_id text,
 submitted_at timestamptz not null default now(),
 reviewed_at timestamptz,
 unique(tenant_id,provider_reference)
);
create index if not exists manual_payment_submissions_review_idx
 on commerce.manual_payment_submissions(tenant_id,status,submitted_at desc);
alter table commerce.manual_payment_submissions enable row level security;
alter table commerce.manual_payment_submissions force row level security;
revoke all on commerce.manual_payment_submissions from anon,authenticated;
grant select,insert,update on commerce.manual_payment_submissions to service_role;