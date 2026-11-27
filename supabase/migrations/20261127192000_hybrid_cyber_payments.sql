create table if not exists cyber_private.service_payments(
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references cyber_private.service_requests(id) on delete restrict,
 reference text not null unique,
 amount numeric(12,2) not null check(amount>0),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 provider text not null default 'paystack',
 status text not null default 'pending' check(status in ('pending','paid','failed','refunded')),
 authorization_url text,
 access_code text,
 provider_transaction_id text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 paid_at timestamptz
);
create index if not exists cyber_service_payments_request_idx on cyber_private.service_payments(request_id,created_at desc);
grant usage on schema cyber_private to barkalmo_backend;
grant select,insert,update on cyber_private.service_options,cyber_private.service_payments to barkalmo_backend;
