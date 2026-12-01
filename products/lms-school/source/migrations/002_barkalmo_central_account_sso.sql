-- Link existing LMS identities to stable Barkalmo account IDs without merging school data.
create table if not exists public.barkalmo_account_links (
  ecosystem_account_id text primary key,
  user_id uuid not null unique references public.users(id) on delete cascade,
  linked_at timestamptz not null default now()
);
create index if not exists barkalmo_account_links_user_idx on public.barkalmo_account_links(user_id);
alter table public.barkalmo_account_links enable row level security;
revoke all on public.barkalmo_account_links from anon, authenticated;
grant all on public.barkalmo_account_links to service_role;
