-- Public collaborator and partner directory managed from the Barkalmo Super Admin Control Centre.
create table if not exists public.company_partners (
 id uuid primary key default gen_random_uuid(),
 organization_name text not null check(length(trim(organization_name)) between 2 and 140),
 relationship_type text not null check(relationship_type in ('partner','collaborator')),
 logo_url text not null check(logo_url ~* '^https://'),
 destination_url text not null check(destination_url ~* '^https://'),
 tagline text not null default '' check(length(tagline)<=180),
 sort_order integer not null default 100 check(sort_order between 0 and 10000),
 enabled boolean not null default true,
 updated_by text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists company_partners_public_order_idx on public.company_partners(enabled,sort_order,organization_name);
alter table public.company_partners enable row level security;
alter table public.company_partners force row level security;
revoke all on public.company_partners from public,anon,authenticated;
grant select,insert,update,delete on public.company_partners to barkalmo_backend;
drop policy if exists company_partners_backend_all on public.company_partners;
create policy company_partners_backend_all on public.company_partners for all to barkalmo_backend using(true) with check(true);
comment on table public.company_partners is 'Approved public collaborator and partner organizations displayed in the Barkalmo website footer.';