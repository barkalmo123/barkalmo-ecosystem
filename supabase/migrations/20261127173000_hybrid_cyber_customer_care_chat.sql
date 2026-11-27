alter table cyber_private.customer_care_cases add column if not exists guest_token_hash text;
alter table cyber_private.customer_care_cases add column if not exists guest_token_expires_at timestamptz;
create unique index if not exists cyber_care_guest_token_hash_idx on cyber_private.customer_care_cases(guest_token_hash) where guest_token_hash is not null;
create table if not exists cyber_private.customer_care_messages(
 id uuid primary key default gen_random_uuid(),
 case_id uuid not null references cyber_private.customer_care_cases(id) on delete restrict,
 author_type text not null check(author_type in ('customer','staff')),
 author_account_id text,
 message text not null check(length(message) between 1 and 4000),
 created_at timestamptz not null default now()
);
create index if not exists cyber_care_messages_thread_idx on cyber_private.customer_care_messages(case_id,created_at asc);
alter table cyber_private.customer_care_messages enable row level security;
alter table cyber_private.customer_care_messages force row level security;
revoke all on cyber_private.customer_care_messages from public,anon,authenticated;
grant select,insert on cyber_private.customer_care_messages to barkalmo_backend;
drop policy if exists cyber_care_messages_backend on cyber_private.customer_care_messages;
create policy cyber_care_messages_backend on cyber_private.customer_care_messages for all to barkalmo_backend using(true) with check(true);
