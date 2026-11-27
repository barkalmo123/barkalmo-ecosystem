create extension if not exists pgcrypto;
alter table cyber_private.service_requests alter column customer_account_id drop not null;
alter table cyber_private.service_requests add column if not exists guest_name text;
alter table cyber_private.service_requests add column if not exists guest_email text;
alter table cyber_private.service_requests add column if not exists guest_token_hash text;
alter table cyber_private.service_requests add column if not exists guest_token_expires_at timestamptz;
do $ begin if not exists(select 1 from pg_constraint where conname='cyber_guest_identity_check') then alter table cyber_private.service_requests add constraint cyber_guest_identity_check check(customer_account_id is not null or (guest_name is not null and guest_email is not null and guest_token_hash is not null)) not valid; end if; end $;
alter table cyber_private.service_requests validate constraint cyber_guest_identity_check;
create unique index if not exists cyber_guest_token_hash_idx on cyber_private.service_requests(guest_token_hash) where guest_token_hash is not null;
create table if not exists cyber_private.public_updates(
 id uuid primary key default gen_random_uuid(), title text not null check(length(title) between 3 and 140),
 body text not null check(length(body) between 3 and 3000), category text not null default 'announcement',
 status text not null default 'draft' check(status in ('draft','published','archived')),
 starts_at timestamptz, ends_at timestamptz, created_by text not null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists cyber_public_updates_live_idx on cyber_private.public_updates(status,starts_at,created_at desc);
create table if not exists cyber_private.official_contacts(
 id uuid primary key default gen_random_uuid(), display_name text not null, role_title text not null,
 email text, phone text, whatsapp text, is_primary boolean not null default false,
 active boolean not null default true, sort_order integer not null default 100,
 updated_by text not null, updated_at timestamptz not null default now(),
 check(email is not null or phone is not null or whatsapp is not null)
);
create table if not exists cyber_private.customer_care_cases(
 id uuid primary key default gen_random_uuid(),
 reference text not null unique default ('CC-'||to_char(now(),'YYMMDD')||'-'||upper(substr(encode(gen_random_bytes(5),'hex'),1,8))),
 customer_account_id text references identity_private.accounts(id) on delete restrict,
 guest_name text, guest_email text, guest_phone text,
 channel text not null check(channel in ('chat','call','email','web')),
 subject text not null check(length(subject) between 3 and 160),
 message text not null check(length(message) between 5 and 4000),
 status text not null default 'open' check(status in ('open','assigned','waiting_customer','resolved','closed')),
 assigned_to text, internal_note text, version integer not null default 1,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(customer_account_id is not null or (guest_name is not null and (guest_email is not null or guest_phone is not null)))
);
create index if not exists cyber_care_queue_idx on cyber_private.customer_care_cases(status,created_at asc);
create table if not exists cyber_private.customer_care_events(
 id uuid primary key default gen_random_uuid(), case_id uuid not null references cyber_private.customer_care_cases(id) on delete restrict,
 actor_account_id text, event_type text not null, note text, created_at timestamptz not null default now()
);
alter table cyber_private.public_updates enable row level security;
alter table cyber_private.public_updates force row level security;
alter table cyber_private.official_contacts enable row level security;
alter table cyber_private.official_contacts force row level security;
alter table cyber_private.customer_care_cases enable row level security;
alter table cyber_private.customer_care_cases force row level security;
alter table cyber_private.customer_care_events enable row level security;
alter table cyber_private.customer_care_events force row level security;
revoke all on all tables in schema cyber_private from public,anon,authenticated;
grant usage on schema cyber_private to barkalmo_backend;
grant select,insert,update,delete on cyber_private.public_updates to barkalmo_backend;
grant select,insert,update,delete on cyber_private.official_contacts to barkalmo_backend;
grant select,insert,update on cyber_private.customer_care_cases to barkalmo_backend;
grant select,insert on cyber_private.customer_care_events to barkalmo_backend;
drop policy if exists cyber_updates_backend on cyber_private.public_updates;\ndrop policy if exists cyber_updates_backend on cyber_private.public_updates;
create policy cyber_updates_backend on cyber_private.public_updates for all to barkalmo_backend using(true) with check(true);
drop policy if exists cyber_contacts_backend on cyber_private.official_contacts;\ndrop policy if exists cyber_contacts_backend on cyber_private.official_contacts;
create policy cyber_contacts_backend on cyber_private.official_contacts for all to barkalmo_backend using(true) with check(true);
drop policy if exists cyber_care_backend on cyber_private.customer_care_cases;\ndrop policy if exists cyber_care_backend on cyber_private.customer_care_cases;
create policy cyber_care_backend on cyber_private.customer_care_cases for all to barkalmo_backend using(true) with check(true);
drop policy if exists cyber_care_events_backend on cyber_private.customer_care_events;\ndrop policy if exists cyber_care_events_backend on cyber_private.customer_care_events;
create policy cyber_care_events_backend on cyber_private.customer_care_events for all to barkalmo_backend using(true) with check(true);
insert into cyber_private.official_contacts(display_name,role_title,email,is_primary,active,sort_order,updated_by)
select 'Barkalmo Cyber Customer Care','Customer Care','cyber@barkalmo.co.ke',true,true,1,'system'
where not exists(select 1 from cyber_private.official_contacts where email='cyber@barkalmo.co.ke');
insert into access_private.capability_catalog(capability_key,label,category,assignable)
values('cyber:care:manage','Manage Hybrid Cyber customer care','cyber',true)
on conflict(capability_key) do nothing;
insert into access_private.role_capabilities(role_id,capability_key)
select id,'cyber:care:manage' from access_private.roles where role_key='super-admin'
on conflict do nothing;
comment on schema cyber_private is 'Hybrid Cyber catalogue, guest and registered service requests, public updates, official contacts and customer care. Trusted backend only.';
