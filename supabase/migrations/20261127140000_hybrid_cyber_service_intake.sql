create schema if not exists cyber_private;
create table if not exists cyber_private.service_catalogue (
 service_key text primary key check(service_key ~ '^[a-z][a-z0-9-]{2,60}$'),
 name text not null check(length(name) between 2 and 120),
 description text not null default '' check(length(description)<=1200),
 delivery_modes text[] not null default array['remote']::text[] check(cardinality(delivery_modes)>0 and delivery_modes <@ array['remote','onsite']::text[]),
 estimated_turnaround text not null default 'To be confirmed',
 price_from numeric(12,2) check(price_from is null or price_from>=0),
 currency text not null default 'KES' check(currency ~ '^[A-Z]{3}$'),
 active boolean not null default true, sort_order integer not null default 100,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists cyber_private.service_requests (
 id uuid primary key default gen_random_uuid(),
 reference text not null unique default ('HC-'||to_char(now(),'YYMMDD')||'-'||upper(substr(encode(gen_random_bytes(5),'hex'),1,8))),
 customer_account_id text not null references identity_private.accounts(id) on delete restrict,
 service_key text not null references cyber_private.service_catalogue(service_key) on delete restrict,
 delivery_mode text not null check(delivery_mode in ('remote','onsite')),
 contact_phone text check(contact_phone is null or length(contact_phone) between 7 and 30),
 preferred_contact text not null default 'ecosystem' check(preferred_contact in ('ecosystem','phone','email')),
 preferred_time text check(preferred_time is null or length(preferred_time)<=120),
 summary text not null check(length(summary) between 8 and 180),
 details text not null default '' check(length(details)<=5000),
 status text not null default 'received' check(status in ('received','triaged','awaiting_customer','quoted','in_progress','ready_for_review','completed','cancelled')),
 assigned_operator_id text, quoted_amount numeric(12,2) check(quoted_amount is null or quoted_amount>=0),
 quote_currency text not null default 'KES' check(quote_currency ~ '^[A-Z]{3}$'),
 version integer not null default 1 check(version>0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists cyber_requests_customer_idx on cyber_private.service_requests(customer_account_id,created_at desc);
create index if not exists cyber_requests_queue_idx on cyber_private.service_requests(status,created_at asc);
create table if not exists cyber_private.service_request_events (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references cyber_private.service_requests(id) on delete restrict,
 actor_account_id text, event_type text not null check(event_type in ('request_created','status_changed','assigned','quote_updated','note_added')),
 from_status text, to_status text, note text check(note is null or length(note)<=2000),
 created_at timestamptz not null default now()
);
create index if not exists cyber_request_events_timeline_idx on cyber_private.service_request_events(request_id,created_at asc);
insert into cyber_private.service_catalogue(service_key,name,description,delivery_modes,estimated_turnaround,sort_order) values
('document-support','Document & CV Support','CV formatting, document editing, application letters and professional document preparation.',array['remote','onsite'],'1–2 working days',10),
('online-applications','Online Applications & e-Government Support','Guided assistance with online forms, account access and digital public-service applications. Customers retain control of credentials and final submission.',array['remote','onsite'],'Same day where possible',20),
('computer-support','Computer & Software Support','Computer troubleshooting, software installation guidance, updates and productivity setup.',array['remote','onsite'],'By appointment',30),
('data-entry','Data Entry & Spreadsheet Support','Data entry, spreadsheet formatting, data cleaning and office productivity support.',array['remote','onsite'],'Quoted per task',40),
('business-digital-support','Small Business Digital Support','Email setup, business profile support, basic website assistance and digital workflow setup.',array['remote','onsite'],'Quoted per task',50),
('cyber-awareness','Cybersecurity Awareness & Safety','Practical account safety, privacy guidance, phishing awareness and basic device security advice.',array['remote','onsite'],'By appointment',60)
on conflict(service_key) do update set name=excluded.name,description=excluded.description,delivery_modes=excluded.delivery_modes,estimated_turnaround=excluded.estimated_turnaround,sort_order=excluded.sort_order,updated_at=now();
alter table cyber_private.service_catalogue enable row level security;
alter table cyber_private.service_catalogue force row level security;
alter table cyber_private.service_requests enable row level security;
alter table cyber_private.service_requests force row level security;
alter table cyber_private.service_request_events enable row level security;
alter table cyber_private.service_request_events force row level security;
revoke all on schema cyber_private from public,anon,authenticated;
revoke all on all tables in schema cyber_private from public,anon,authenticated;
grant usage on schema cyber_private to barkalmo_backend;
grant select,insert,update on cyber_private.service_catalogue to barkalmo_backend;
grant select,insert,update on cyber_private.service_requests to barkalmo_backend;
grant select,insert on cyber_private.service_request_events to barkalmo_backend;
create policy cyber_catalogue_backend on cyber_private.service_catalogue for all to barkalmo_backend using(true) with check(true);
create policy cyber_requests_backend on cyber_private.service_requests for all to barkalmo_backend using(true) with check(true);
create policy cyber_events_backend on cyber_private.service_request_events for all to barkalmo_backend using(true) with check(true);
insert into access_private.capability_catalog(capability_key,label,category,assignable) values('cyber:request:create','Submit Hybrid Cyber service requests','cyber',true) on conflict(capability_key) do nothing;
insert into access_private.role_capabilities(role_id,capability_key) select id,'cyber:request:create' from access_private.roles where role_key='customer' on conflict do nothing;
insert into access_private.role_capabilities(role_id,capability_key) select id,'cyber:operations:use' from access_private.roles where role_key='super-admin' on conflict do nothing;
comment on schema cyber_private is 'Hybrid Cyber service catalogue, customer requests and operational timeline. Access only through the trusted Ecosystem backend.';
