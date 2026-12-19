-- Superadmin-controlled offline authorization lease policy (central identity DB only).
create table if not exists identity_private.offline_company_lease_policy (
 policy_id smallint primary key default 1 check (policy_id=1),
 max_lifetime_seconds integer not null default 86400 check (max_lifetime_seconds between 300 and 2592000),
 policy_version bigint not null default 1 check (policy_version>0),
 updated_by text references identity_private.accounts(id) on delete restrict,
 updated_at timestamptz not null default now()
);
insert into identity_private.offline_company_lease_policy(policy_id,max_lifetime_seconds,policy_version)
values(1,86400,1) on conflict(policy_id) do nothing;
alter table identity_private.offline_company_lease_policy enable row level security;
revoke all on identity_private.offline_company_lease_policy from public,anon,authenticated;
grant select,insert,update on identity_private.offline_company_lease_policy to barkalmo_backend;
create policy offline_company_lease_policy_backend_all on identity_private.offline_company_lease_policy
 for all to barkalmo_backend using (true) with check (true);

insert into access_private.capability_catalog(capability_key,label,category,assignable) values
 ('offline-company:lease-policy:manage','Manage Offline Company authorization policy','offline-company',false)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;
