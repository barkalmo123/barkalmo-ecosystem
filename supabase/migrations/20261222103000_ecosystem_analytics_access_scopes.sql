-- Analytics capabilities and role-level module scopes. The application
-- backend is the only runtime that may read or change this private authority.
insert into access_private.capability_catalog(capability_key,label,category,assignable) values
 ('analytics:ecosystem:read','Read Ecosystem Intelligence reports','analytics',true),
 ('analytics:ecosystem:analyze','Analyze ecosystem performance data','analytics',true),
 ('analytics:reports:export','Export ecosystem analytics reports','analytics',true),
 ('analytics:analysis:upload','Upload revised analytics for review','analytics',true),
 ('analytics:analysis:review','Review and approve submitted analyses','analytics',true),
 ('analytics:access:manage','Manage assigned analytics access scopes','analytics',false)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;

insert into access_private.role_capabilities(role_id,capability_key)
select r.id,c.capability_key
from access_private.roles r
cross join access_private.capability_catalog c
where r.role_key='super-admin' and c.capability_key like 'analytics:%'
on conflict do nothing;

create table if not exists access_private.analytics_module_catalog (
 module_id text primary key check(module_id ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
 label text not null check(length(trim(label)) between 2 and 120),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

insert into access_private.analytics_module_catalog(module_id,label) values
 ('business-commerce','Business eShop & Merchant Portal'),
 ('academy','Barkalmo Academy'),
 ('barkalmo-ai','Barkalmo AI'),
 ('code-studio','Code Studio'),
 ('cinema-studio','Cinema Studio'),
 ('community','Community Hub'),
 ('barkalmo-connect','Barkalmo Connect'),
 ('careers','Careers'),
 ('investor-platform','Investor Platform'),
 ('lms-school','LMS School'),
 ('professional-services','Professional Services'),
 ('hybrid-cyber','Cyber Services'),
 ('ride','Ride Services'),
 ('website-builder','Website Builder'),
 ('finance','Company Finance'),
 ('hr','Human Resources')
on conflict(module_id) do update set label=excluded.label,active=true,updated_at=now();

create table if not exists access_private.role_module_scopes (
 role_id uuid not null references access_private.roles(id) on delete cascade,
 module_id text not null references access_private.analytics_module_catalog(module_id),
 granted_by text not null,
 created_at timestamptz not null default now(),
 primary key(role_id,module_id)
);
create index if not exists role_module_scopes_module_idx
 on access_private.role_module_scopes(module_id,role_id);

alter table access_private.analytics_module_catalog enable row level security;
alter table access_private.analytics_module_catalog force row level security;
alter table access_private.role_module_scopes enable row level security;
alter table access_private.role_module_scopes force row level security;
revoke all on schema access_private from public, anon, authenticated;
revoke all on access_private.analytics_module_catalog from public, anon, authenticated;
revoke all on access_private.role_module_scopes from public, anon, authenticated;
grant usage on schema access_private to barkalmo_backend;
grant select on access_private.analytics_module_catalog to barkalmo_backend;
grant select,insert,update,delete on access_private.role_module_scopes to barkalmo_backend;
create policy analytics_module_catalog_backend_read on access_private.analytics_module_catalog for select to barkalmo_backend using (true);
create policy role_module_scopes_backend_all on access_private.role_module_scopes for all to barkalmo_backend using (true) with check (true);
