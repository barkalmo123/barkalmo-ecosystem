-- Building with Barkalmo asset metadata and quota reservations.
-- Review and apply only through the approved database migration process.
-- This migration is NOT applied to any live database by this commit.

begin;

create table if not exists builder.website_assets (
  asset_id text primary key,
  project_id text not null,
  owner_account_id text not null,
  object_key text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 160),
  content_type text not null check (content_type in (
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
    'font/woff', 'font/woff2', 'application/pdf'
  )),
  size_bytes bigint not null check (size_bytes > 0),
  status text not null default 'pending_scan'
    check (status in ('pending_scan', 'ready', 'rejected')),
  checksum text,
  rejection_reason text,
  created_at timestamptz not null default now(),
  scanned_at timestamptz,
  constraint website_assets_project_owner_fk
    foreign key (owner_account_id, project_id)
    references builder.website_projects (owner_account_id, project_id)
    on delete cascade
);

create index if not exists website_assets_owner_created_idx
  on builder.website_assets (owner_account_id, created_at desc, asset_id desc);
create index if not exists website_assets_project_created_idx
  on builder.website_assets (owner_account_id, project_id, created_at desc);
create index if not exists website_assets_quota_usage_idx
  on builder.website_assets (owner_account_id, status)
  where status in ('pending_scan', 'ready');

alter table builder.website_assets enable row level security;
revoke all on builder.website_assets from public, anon, authenticated;
grant select, insert, update, delete on builder.website_assets to service_role;

comment on table builder.website_assets is
  'Private metadata for account-owned website assets. Storage objects remain in a private object bucket.';

commit;
