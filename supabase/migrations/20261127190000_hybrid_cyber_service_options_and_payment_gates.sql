create table if not exists cyber_private.service_options(
 id uuid primary key default gen_random_uuid(),
 service_key text not null references cyber_private.service_catalogue(service_key) on delete cascade,
 option_key text not null,
 name text not null,
 description text not null default '',
 fulfilment_type text not null check(fulfilment_type in ('online_application','downloadable_output','assisted_service')),
 pricing_mode text not null default 'unset' check(pricing_mode in ('unset','free','fixed','quote_required')),
 amount numeric(12,2),
 currency text not null default 'KES' check(currency ~ '^[A-Z]{3}$'),
 output_label text,
 output_storage_key text,
 active boolean not null default true,
 sort_order integer not null default 100,
 updated_by text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(service_key,option_key),
 check((pricing_mode='fixed' and amount is not null and amount>=0) or (pricing_mode<>'fixed' and amount is null))
);
alter table cyber_private.service_requests add column if not exists service_option_id uuid references cyber_private.service_options(id);
alter table cyber_private.service_requests add column if not exists payment_status text not null default 'not_required' check(payment_status in ('not_required','awaiting_payment','paid','payment_failed','refunded'));
alter table cyber_private.service_requests add column if not exists payment_reference text;
alter table cyber_private.service_requests add column if not exists payment_amount numeric(12,2);
alter table cyber_private.service_requests add column if not exists payment_currency text;
alter table cyber_private.service_requests add column if not exists output_storage_key text;
alter table cyber_private.service_requests add column if not exists output_file_name text;
create index if not exists cyber_service_options_active_idx on cyber_private.service_options(service_key,active,sort_order);
create index if not exists cyber_service_requests_option_idx on cyber_private.service_requests(service_option_id,created_at desc);
