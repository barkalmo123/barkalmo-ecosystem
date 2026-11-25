create schema if not exists access_private;

do $$ begin
 if not exists (select 1 from pg_roles where rolname='barkalmo_backend') then
  execute 'create role barkalmo_backend nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls';
 end if;
end $$;

create table access_private.capability_catalog (
 capability_key text primary key check (capability_key ~ '^[a-z][a-z0-9:_-]{2,100}$'),
 label text not null, category text not null, assignable boolean not null default true,
 created_at timestamptz not null default now()
);
create table access_private.roles (
 id uuid primary key default gen_random_uuid(),
 role_key text not null check (role_key ~ '^[a-z][a-z0-9-]{2,39}$'),
 name text not null check (length(name) between 2 and 80),
 description text not null default '' check (length(description) <= 500),
 scope text not null check (scope in ('global','department')), department_id text,
 system_managed boolean not null default false, version integer not null default 1 check (version > 0),
 created_by text not null, created_at timestamptz not null default now(), updated_by text,
 updated_at timestamptz not null default now(),
 check ((scope='global' and department_id is null) or (scope='department' and department_id is not null))
);
create unique index access_roles_key_scope_unique on access_private.roles(role_key,scope,coalesce(department_id,''));
create table access_private.role_capabilities (
 role_id uuid not null references access_private.roles(id) on delete cascade,
 capability_key text not null references access_private.capability_catalog(capability_key),
 primary key(role_id,capability_key)
);
create table access_private.role_assignments (
 id uuid primary key default gen_random_uuid(),
 account_id text not null check (length(account_id) between 3 and 128),
 role_id uuid not null references access_private.roles(id), department_id text,
 assigned_by text not null, reason_hash text not null check (reason_hash ~ '^[a-f0-9]{64}$'),
 assigned_at timestamptz not null default now(), revoked_at timestamptz, revoked_by text, revoke_reason_hash text,
 check ((revoked_at is null and revoked_by is null and revoke_reason_hash is null) or
        (revoked_at is not null and revoked_by is not null and revoke_reason_hash ~ '^[a-f0-9]{64}$'))
);
create unique index access_assignments_active_unique on access_private.role_assignments(account_id,role_id,coalesce(department_id,'')) where revoked_at is null;
create index access_assignments_account_idx on access_private.role_assignments(account_id,revoked_at);
create index access_assignments_department_idx on access_private.role_assignments(department_id,revoked_at);
create table access_private.rate_limit_buckets (
 bucket_key text primary key, window_started_at timestamptz not null,
 request_count integer not null check (request_count >= 0), expires_at timestamptz not null,
 updated_at timestamptz not null default now()
);
create index access_rate_limit_expiry_idx on access_private.rate_limit_buckets(expires_at);

create or replace function access_private.account_exists(p_account_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, auth
as $$ select exists(select 1 from auth.users where id=p_account_id); $$;
revoke all on function access_private.account_exists(uuid) from public, anon, authenticated;

insert into access_private.capability_catalog(capability_key,label,category,assignable) values
('admin:dashboard:read','Administrator dashboard','admin',true),
('admin:accounts:read','Accounts and identities','identity',true),
('admin:accounts:manage','Account administration','identity',true),
('admin:permissions:manage','Manage roles and permissions','access',true),
('admin:permissions:global','Manage global roles and access','access',false),
('admin:permissions:supermanage','Root access-control authority','access',false),
('admin:products:manage','Products and services','admin',true),
('admin:academy:courses:manage','Academy courses','academy',true),
('admin:academy:learners:read','Learners and enrolments','academy',true),
('admin:academy:tutors:manage','Tutors and facilitators','academy',true),
('admin:lms:manage','LMS School','lms',true),
('admin:cyber:manage','Hybrid cyber operations','cyber',true),
('admin:community:manage','Community moderation','community',true),
('admin:code-studio:manage','Code Studio','products',true),
('admin:ai:manage','Barkalmo AI','products',true),
('admin:careers:manage','Careers and applications','careers',true),
('admin:orders:manage','Orders and fulfilment','commerce',true),
('admin:investors:manage','Investor workflows','business',true),
('admin:billing:manage','Plans, billing and payments','billing',true),
('admin:usage:read','Usage and entitlements','billing',true),
('admin:domains:manage','Domains and hosting','domains',true),
('admin:reports:read','Reports and analytics','analytics',true),
('admin:notifications:manage','Notifications','operations',true),
('admin:audit:read','Audit trail','security',true),
('admin:security:read','Security Operations Centre','security',true),
('admin:integrations:manage','Integrations and API','integrations',true),
('admin:settings:manage','System settings','admin',true),
('hr:employees:read','Employee directory','hr',true),
('hr:employees:manage','Employee administration','hr',true),
('hr:compensation:read','Payroll and salary amounts (legacy UI)','hr',true),
('hr:payroll:amounts:read','Payroll amounts','hr',true),
('hr:payroll:payment-status:read','Employee paid/unpaid status','hr',true),
('hr:payroll:workflow:use','Payroll workflow','hr',true),
('hr:vacancies:manage','Vacancy administration','hr',true),
('hr:workforce:read','Workforce planning read','hr',true),
('hr:workforce:manage','Workforce planning manage','hr',true),
('team:collaboration:use','Team collaboration','team',true),
('finance:dashboard:read','Company finance dashboard','finance',true),
('finance:accounting:read','Accounting and reconciliation read','finance',true),
('finance:budget:manage','Company budget management','finance',true),
('finance:company:manage','Company finance management','finance',true),
('finance:company:read','Company finance read','finance',true),
('finance:reconcile','Settlement reconciliation','finance',true),
('finance:supplier:manage','Supplier management','finance',true)
on conflict (capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;

insert into access_private.roles(role_key,name,description,scope,department_id,system_managed,created_by)
values('super-admin','Super Administrator','System-managed initial administrator role with full ecosystem access.','global',null,true,'system-bootstrap')
on conflict do nothing;
insert into access_private.role_capabilities(role_id,capability_key)
select r.id,c.capability_key from access_private.roles r cross join access_private.capability_catalog c
where r.role_key='super-admin' and r.system_managed=true on conflict do nothing;

insert into audit_private.producer_registry(producer_id,product_id,active,key_version)
values('admin-control-plane','admin',true,1) on conflict (producer_id) do nothing;

alter table access_private.capability_catalog enable row level security;
alter table access_private.roles enable row level security;
alter table access_private.role_capabilities enable row level security;
alter table access_private.role_assignments enable row level security;
alter table access_private.rate_limit_buckets enable row level security;
revoke all on schema access_private from public,anon,authenticated;
revoke all on all tables in schema access_private from public,anon,authenticated;
grant usage on schema access_private to barkalmo_backend;
grant select on access_private.capability_catalog to barkalmo_backend;
grant select,insert,update on access_private.roles to barkalmo_backend;
grant select,insert,delete on access_private.role_capabilities to barkalmo_backend;
grant select,insert,update on access_private.role_assignments to barkalmo_backend;
grant select,insert,update,delete on access_private.rate_limit_buckets to barkalmo_backend;
grant execute on function access_private.account_exists(uuid) to barkalmo_backend;
create policy access_capabilities_backend_read on access_private.capability_catalog for select to barkalmo_backend using (true);
create policy access_roles_backend_all on access_private.roles for all to barkalmo_backend using (true) with check (true);
create policy access_role_capabilities_backend_all on access_private.role_capabilities for all to barkalmo_backend using (true) with check (true);
create policy access_assignments_backend_all on access_private.role_assignments for all to barkalmo_backend using (true) with check (true);
create policy access_rate_limits_backend_all on access_private.rate_limit_buckets for all to barkalmo_backend using (true) with check (true);
create policy audit_events_backend_all on audit_private.audit_events for all to barkalmo_backend using (true) with check (true);
create policy audit_producers_backend_read on audit_private.producer_registry for select to barkalmo_backend using (true);
grant usage on schema audit_private to barkalmo_backend;
grant select,insert on audit_private.audit_events to barkalmo_backend;
grant select on audit_private.producer_registry to barkalmo_backend;
grant connect on database postgres to barkalmo_backend;
grant usage on schema auth to barkalmo_backend;
