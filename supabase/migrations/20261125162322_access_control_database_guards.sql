create or replace function access_private.guard_role_assignment_scope()
returns trigger language plpgsql
set search_path = pg_catalog, access_private
as $$
declare role_scope text; role_department text;
begin
 select scope,department_id into role_scope,role_department from access_private.roles where id=new.role_id;
 if not found then raise exception 'Role does not exist'; end if;
 if role_scope='global' and new.department_id is not null then raise exception 'Global role assignments cannot have a department'; end if;
 if role_scope='department' and new.department_id is distinct from role_department then raise exception 'Assignment department must match role department'; end if;
 return new;
end;
$$;
revoke all on function access_private.guard_role_assignment_scope() from public,anon,authenticated;
grant execute on function access_private.guard_role_assignment_scope() to barkalmo_backend;

create or replace function access_private.protect_system_role()
returns trigger language plpgsql
set search_path = pg_catalog, access_private
as $$
declare role_id_value uuid; managed boolean;
begin
 if tg_table_name='roles' then
  if old.system_managed then raise exception 'System-managed roles cannot be changed'; end if;
  return old;
 end if;
 role_id_value=coalesce(old.role_id,new.role_id);
 select system_managed into managed from access_private.roles where id=role_id_value;
 if managed then raise exception 'System-managed role capabilities cannot be changed'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$$;
revoke all on function access_private.protect_system_role() from public,anon,authenticated;
grant execute on function access_private.protect_system_role() to barkalmo_backend;

drop trigger if exists access_role_assignment_scope_guard on access_private.role_assignments;
create trigger access_role_assignment_scope_guard before insert or update on access_private.role_assignments for each row execute function access_private.guard_role_assignment_scope();
drop trigger if exists access_roles_system_guard on access_private.roles;
create trigger access_roles_system_guard before update on access_private.roles for each row execute function access_private.protect_system_role();
drop trigger if exists access_role_capabilities_system_guard on access_private.role_capabilities;
create trigger access_role_capabilities_system_guard before insert or update or delete on access_private.role_capabilities for each row execute function access_private.protect_system_role();
