begin;
create table if not exists builder.website_publications (
 publication_id uuid primary key default gen_random_uuid(),
 project_id text not null unique,
 owner_account_id text not null,
 site_slug text not null unique,
 published_version integer not null check (published_version > 0),
 published_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint website_publications_project_owner_fk foreign key (owner_account_id,project_id)
  references builder.website_projects(owner_account_id,project_id) on delete cascade,
 constraint website_publications_slug_format check (site_slug ~ '^[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$')
);
create index if not exists website_publications_owner_idx on builder.website_publications(owner_account_id,updated_at desc);
alter table builder.website_publications enable row level security;
revoke all on builder.website_publications from public,anon,authenticated;
grant select,insert,update,delete on builder.website_publications to service_role;
comment on table builder.website_publications is 'Public website routing registry. Only owner-authenticated builder operations may create or remove publications; public reads occur through the trusted platform server.';
commit;
