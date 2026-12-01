-- Public company leadership directory. Contains only explicitly approved display fields.
create table if not exists public.company_public_team (
 id uuid primary key default gen_random_uuid(),
 role_key text not null check(role_key in ('system_administrator','ceo_director','department_head','customer_care','system_troubleshooter')),
 display_name varchar(120) not null,
 job_title varchar(160) not null,
 department_name varchar(100) not null default '',
 sort_order integer not null default 100,
 published boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 updated_by uuid not null
);
create index if not exists company_public_team_published_order_idx on public.company_public_team(published,sort_order,display_name);
alter table public.company_public_team enable row level security;
revoke all on public.company_public_team from anon,authenticated;
grant select,insert,update,delete on public.company_public_team to service_role;
