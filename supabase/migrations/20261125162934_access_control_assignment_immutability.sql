create or replace function access_private.guard_role_assignment_scope()
returns trigger language plpgsql
set search_path = pg_catalog, access_private
as $$
declare role_scope text; role_department text;
begin
 if tg_op='UPDATE' then
  if new.account_id is distinct from old.account_id or new.role_id is distinct from old.role_id
   or new.department_id is distinct from old.department_id or new.assigned_by is distinct from old.assigned_by
   or new.reason_hash is distinct from old.reason_hash or new.assigned_at is distinct from old.assigned_at then
   raise exception 'Role assignment identity fields are immutable';
  end if;
  if old.revoked_at is not null and new.revoked_at is null then raise exception 'Revoked assignments cannot be reactivated'; end if;
 end if;
 if tg_op='INSERT' or new.account_id is distinct from old.account_id then
  if new.account_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     or not access_private.account_exists(new.account_id::uuid) then raise exception 'Assigned account does not exist in Supabase Auth'; end if;
 end if;
 select scope,department_id into role_scope,role_department from access_private.roles where id=new.role_id;
 if not found then raise exception 'Role does not exist'; end if;
 if role_scope='global' and new.department_id is not null then raise exception 'Global role assignments cannot have a department'; end if;
 if role_scope='department' and new.department_id is distinct from role_department then raise exception 'Assignment department must match role department'; end if;
 return new;
end;
$$;
create or replace function access_private.protect_system_role()
returns trigger language plpgsql
set search_path = pg_catalog, access_private
as $$
declare role_id_value uuid; managed boolean;
begin
 if tg_table_name='roles' then
  if old.system_managed then raise exception 'System-managed roles cannot be changed'; end if;
  if new.system_managed is distinct from old.system_managed or new.role_key is distinct from old.role_key
   or new.scope is distinct from old.scope or new.department_id is distinct from old.department_id
   or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
   raise exception 'Role identity and scope fields are immutable';
  end if;
  return new;
 end if;
 role_id_value=coalesce(old.role_id,new.role_id);
 select system_managed into managed from access_private.roles where id=role_id_value;
 if managed then raise exception 'System-managed role capabilities cannot be changed'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$$;
