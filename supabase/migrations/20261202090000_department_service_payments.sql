-- Department-level customer service payment attribution and immutable daily-payment history.
create schema if not exists hr_private;
create table if not exists hr_private.department_service_payments (
 payment_id uuid primary key default gen_random_uuid(),
 provider text not null check(provider in ('mpesa','paystack','bank_transfer','manual')),
 provider_reference text not null,
 service_key text not null check(length(trim(service_key)) between 2 and 100),
 service_name text not null check(length(trim(service_name)) between 2 and 160),
 department_id text not null check(length(trim(department_id)) between 1 and 128),
 employee_id text,
 customer_account_id text,
 amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null default 'KES' check(currency ~ '^[A-Z]{3}$'),
 payment_status text not null default 'confirmed' check(payment_status='confirmed'),
 paid_at timestamptz not null,
 recorded_at timestamptz not null default now(),
 source_reference text not null,
 metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(metadata)='object'),
 unique(provider,provider_reference),
 unique(source_reference)
);
create index if not exists department_service_payments_employee_date_idx
 on hr_private.department_service_payments(employee_id,paid_at desc) where payment_status='confirmed';
create index if not exists department_service_payments_department_date_idx
 on hr_private.department_service_payments(department_id,paid_at desc) where payment_status='confirmed';
alter table hr_private.department_service_payments enable row level security;
alter table hr_private.department_service_payments force row level security;
revoke all on hr_private.department_service_payments from public,anon,authenticated;
grant select,insert on hr_private.department_service_payments to barkalmo_backend;
drop policy if exists department_service_payments_backend on hr_private.department_service_payments;
create policy department_service_payments_backend on hr_private.department_service_payments
 for all to barkalmo_backend using(true) with check(true);
comment on table hr_private.department_service_payments is
 'Verified customer payments attributed to the delivering department and optional assigned employee. Retained as financial history; visibility is role-scoped and has no time-of-day restriction.';
