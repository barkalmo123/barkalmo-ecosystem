-- Company social destinations are centrally managed by Super Admin.
create table if not exists public.company_social_links (
  id uuid primary key default gen_random_uuid(),
  platform_key text not null unique check (platform_key in ('facebook','instagram','x','linkedin','youtube','tiktok','whatsapp')),
  display_label varchar(80) not null,
  handle varchar(120) not null default '',
  destination_url text not null check (destination_url ~ '^https://[^[:space:]]+$'),
  enabled boolean not null default true,
  sort_order integer not null default 100 check (sort_order between 0 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index if not exists company_social_links_public_order_idx
  on public.company_social_links (sort_order, platform_key) where enabled = true;
alter table public.company_social_links enable row level security;
revoke all on public.company_social_links from anon, authenticated;
grant select, insert, update, delete on public.company_social_links to service_role;
