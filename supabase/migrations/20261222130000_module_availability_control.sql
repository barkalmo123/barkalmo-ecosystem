insert into access_private.capability_catalog(capability_key,label,category,assignable)
values ('admin:module-availability:manage','Manage public module availability','administration',false)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=false;
insert into access_private.role_capabilities(role_id,capability_key)
select id,'admin:module-availability:manage' from access_private.roles where role_key='super-admin'
on conflict do nothing;

create table if not exists analytics_private.module_availability (
 module_id text primary key references access_private.analytics_module_catalog(module_id),
 mode text not null default 'public' check(mode in ('public','preview','admin_only','off')),
 return_at timestamptz,
 maintenance_message text not null default 'This Barkalmo service is temporarily unavailable.' check(length(trim(maintenance_message)) between 3 and 500),
 updated_by text,
 version integer not null default 1 check(version > 0),
 updated_at timestamptz not null default now()
);
insert into analytics_private.module_availability(module_id,mode)
select module_id,'public' from access_private.analytics_module_catalog where active=true
on conflict(module_id) do nothing;

create table if not exists analytics_private.module_availability_events (
 id uuid primary key,
 module_id text not null references access_private.analytics_module_catalog(module_id),
 actor_account_id text not null,
 previous_mode text not null check(previous_mode in ('public','preview','admin_only','off')),
 new_mode text not null check(new_mode in ('public','preview','admin_only','off')),
 previous_return_at timestamptz,
 new_return_at timestamptz,
 previous_message text not null,
 new_message text not null,
 version integer not null,
 created_at timestamptz not null default now()
);
create index if not exists module_availability_events_module_created_idx
 on analytics_private.module_availability_events(module_id,created_at desc);

alter table analytics_private.module_availability enable row level security;
alter table analytics_private.module_availability force row level security;
alter table analytics_private.module_availability_events enable row level security;
alter table analytics_private.module_availability_events force row level security;
revoke all on analytics_private.module_availability from public,anon,authenticated;
revoke all on analytics_private.module_availability_events from public,anon,authenticated;
grant select,insert,update on analytics_private.module_availability to barkalmo_backend;
grant select,insert on analytics_private.module_availability_events to barkalmo_backend;
create policy module_availability_backend_all on analytics_private.module_availability for all to barkalmo_backend using (true) with check (true);
create policy module_availability_events_backend_all on analytics_private.module_availability_events for all to barkalmo_backend using (true) with check (true);
