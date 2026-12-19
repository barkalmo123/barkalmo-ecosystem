-- Private, Superadmin-governed installer registry. Artifacts live in a private S3 bucket.
create table if not exists identity_private.offline_company_releases (
 release_id uuid primary key,
 version text not null check(version ~ '^[0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.-]+)?$'),
 platform text not null check(platform in ('windows','macos','linux','android')),
 architecture text not null check(architecture in ('x64','arm64','armv7')),
 file_name text not null check(file_name ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$'),
 size_bytes bigint not null check(size_bytes between 1 and 1073741824),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 storage_key text not null unique check(storage_key like 'offline-company-installers/%' and storage_key not like '%..%'),
 state text not null check(state in ('draft','verified','published','withdrawn')),
 manifest jsonb,
 signature text,
 signing_key_id text,
 created_by text not null references identity_private.accounts(id) on delete restrict,
 created_at timestamptz not null,
 finalized_by text references identity_private.accounts(id) on delete restrict,
 finalized_at timestamptz,
 published_by text references identity_private.accounts(id) on delete restrict,
 published_at timestamptz,
 withdrawn_by text references identity_private.accounts(id) on delete restrict,
 withdrawn_at timestamptz,
 check((state='draft' and manifest is null and signature is null and signing_key_id is null) or (state<>'draft' and manifest is not null and signature is not null and signing_key_id is not null)),
 check((state in ('published','withdrawn') and published_at is not null and published_by is not null) or state in ('draft','verified'))
);
create index if not exists offline_company_releases_target_idx on identity_private.offline_company_releases(platform,architecture,state,created_at desc);
alter table identity_private.offline_company_releases enable row level security;
revoke all on identity_private.offline_company_releases from public,anon,authenticated;
grant select,insert,update on identity_private.offline_company_releases to barkalmo_backend;
create policy offline_company_releases_backend_all on identity_private.offline_company_releases for all to barkalmo_backend using(true) with check(true);
