-- Keep the global super-admin role fully empowered as the capability catalogue evolves.
-- System-managed roles remain immutable to ordinary role-management operations.
create or replace function access_private.protect_system_role()
returns trigger
language plpgsql
set search_path = pg_catalog, access_private
as $$
declare
  role_id_value uuid;
  managed boolean;
  managed_key text;
begin
  if tg_table_name = 'roles' then
    if old.system_managed then
      raise exception 'System-managed roles cannot be changed';
    end if;
    return new;
  end if;

  role_id_value := case when tg_op = 'DELETE' then old.role_id else new.role_id end;
  select system_managed, role_key
    into managed, managed_key
    from access_private.roles
   where id = role_id_value;

  if managed then
    -- A system super-admin may only gain newly catalogued capabilities.
    -- Its existing grants cannot be edited or removed by normal role operations.
    if tg_op = 'INSERT'
       and managed_key = 'super-admin'
       and exists (
         select 1 from access_private.capability_catalog c
          where c.capability_key = new.capability_key
       ) then
      return new;
    end if;
    raise exception 'System-managed role capabilities cannot be changed';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function access_private.grant_new_capability_to_super_admin()
returns trigger
language plpgsql
set search_path = pg_catalog, access_private
as $$
begin
  insert into access_private.role_capabilities(role_id, capability_key)
  select r.id, new.capability_key
    from access_private.roles r
   where r.role_key = 'super-admin'
     and r.system_managed = true
  on conflict (role_id, capability_key) do nothing;
  return new;
end;
$$;

drop trigger if exists access_super_admin_catalog_sync on access_private.capability_catalog;
create trigger access_super_admin_catalog_sync
after insert on access_private.capability_catalog
for each row execute function access_private.grant_new_capability_to_super_admin();

-- Backfill every capability already registered, including learner, tutor,
-- merchant, cyber operations, onboarding, and future-facing workspace access.
insert into access_private.role_capabilities(role_id, capability_key)
select r.id, c.capability_key
  from access_private.roles r
 cross join access_private.capability_catalog c
 where r.role_key = 'super-admin'
   and r.system_managed = true
on conflict (role_id, capability_key) do nothing;

insert into audit_private.audit_events(
  producer_id, product_id, idempotency_key, event_type, category, severity,
  actor_ref, target_ref, summary, metadata, occurred_at
)
select
  'admin-control-plane',
  'admin',
  gen_random_uuid()::text,
  'access.super_admin.full_ecosystem_granted',
  'access',
  'critical',
  null,
  null,
  'Granted all catalogued ecosystem capabilities to the global super-admin role',
  jsonb_build_object(
    'role_key', 'super-admin',
    'capability_count', (select count(*) from access_private.role_capabilities rc join access_private.roles r on r.id = rc.role_id where r.role_key = 'super-admin'),
    'accounts', jsonb_build_array('moses@barkalmo.co.ke', 'moseswanyama2002@gmail.com'),
    'future_capabilities_auto_granted', true
  ),
  now();
