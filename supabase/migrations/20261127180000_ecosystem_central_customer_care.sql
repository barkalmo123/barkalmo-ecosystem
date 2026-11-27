create schema if not exists support_private;
create table if not exists support_private.cases(
 id uuid primary key default gen_random_uuid(),
 reference text not null unique default ('BK-'||upper(substr(encode(gen_random_bytes(8),'hex'),1,10))),
 customer_account_id uuid,
 guest_name text,
 guest_email text,
 guest_phone text,
 guest_token_hash text,
 guest_token_expires_at timestamptz,
 module_key text not null default 'general',
 category text not null default 'general',
 channel text not null default 'web',
 subject text not null check(length(subject) between 1 and 160),
 initial_message text not null check(length(initial_message) between 1 and 4000),
 status text not null default 'open' check(status in ('open','assigned','waiting_customer','resolved','closed')),
 assigned_to uuid,
 internal_note text,
 version integer not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(customer_account_id is not null or (guest_name is not null and (guest_email is not null or guest_phone is not null)))
);
create index if not exists support_cases_status_created_idx on support_private.cases(status,created_at desc);
create index if not exists support_cases_module_idx on support_private.cases(module_key,status,created_at desc);
create unique index if not exists support_cases_guest_token_idx on support_private.cases(guest_token_hash) where guest_token_hash is not null;
create table if not exists support_private.messages(
 id uuid primary key default gen_random_uuid(),
 case_id uuid not null references support_private.cases(id) on delete restrict,
 author_type text not null check(author_type in ('customer','staff','system')),
 author_account_id uuid,
 message text not null check(length(message) between 1 and 4000),
 created_at timestamptz not null default now()
);
create index if not exists support_messages_case_created_idx on support_private.messages(case_id,created_at asc);
alter table support_private.cases enable row level security;
alter table support_private.cases force row level security;
alter table support_private.messages enable row level security;
alter table support_private.messages force row level security;
revoke all on support_private.cases,support_private.messages from public,anon,authenticated;
grant select,insert,update on support_private.cases to barkalmo_backend;
grant select,insert on support_private.messages to barkalmo_backend;
drop policy if exists support_backend_cases on support_private.cases;
create policy support_backend_cases on support_private.cases for all to barkalmo_backend using(true) with check(true);
drop policy if exists support_backend_messages on support_private.messages;
create policy support_backend_messages on support_private.messages for all to barkalmo_backend using(true) with check(true);
insert into access_private.capability_catalog(capability_key,label,category,assignable)
values('support:cases:manage','Manage central Ecosystem Customer Care cases','customer-support',true)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;
