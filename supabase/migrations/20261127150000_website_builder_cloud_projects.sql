create schema if not exists builder;
create table if not exists builder.website_projects (
 project_id text primary key,
 owner_account_id text not null references identity_private.accounts(id) on delete cascade,
 name text not null check(char_length(name) between 1 and 120),
 template_id text not null,
 editor_mode text not null check(editor_mode in ('visual','custom-code','hybrid')),
 html_source text not null default '', css_source text not null default '', js_source text not null default '',
 content_fields jsonb not null default '{}'::jsonb, custom_code_enabled boolean not null default true,
 status text not null default 'draft' check(status in ('draft','building','preview','published','suspended','archived')),
 current_version integer not null default 1 check(current_version>=1),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint website_projects_owner_project_unique unique(owner_account_id,project_id)
);
create table if not exists builder.website_project_versions (
 project_id text not null, owner_account_id text not null,
 version_number integer not null check(version_number>=1), snapshot jsonb not null,
 created_at timestamptz not null default now(), primary key(project_id,version_number),
 constraint website_project_versions_owner_fk foreign key(owner_account_id,project_id)
 references builder.website_projects(owner_account_id,project_id) on delete cascade
);
create index if not exists website_projects_owner_updated_idx on builder.website_projects(owner_account_id,updated_at desc,project_id);
create index if not exists website_project_versions_owner_created_idx on builder.website_project_versions(owner_account_id,project_id,created_at desc);
alter table builder.website_projects enable row level security;
alter table builder.website_projects force row level security;
alter table builder.website_project_versions enable row level security;
alter table builder.website_project_versions force row level security;
revoke all on schema builder from public,anon,authenticated;
revoke all on all tables in schema builder from public,anon,authenticated;
grant usage on schema builder to barkalmo_backend;
grant select,insert,update,delete on builder.website_projects to barkalmo_backend;
grant select,insert,update,delete on builder.website_project_versions to barkalmo_backend;
drop policy if exists website_projects_backend on builder.website_projects;
create policy website_projects_backend on builder.website_projects for all to barkalmo_backend using(true) with check(true);
drop policy if exists website_project_versions_backend on builder.website_project_versions;
create policy website_project_versions_backend on builder.website_project_versions for all to barkalmo_backend using(true) with check(true);
comment on schema builder is 'Private backend-only storage for account-owned Building with Barkalmo website projects and immutable version history.';
