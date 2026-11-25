create or replace function access_private.guard_role_assignment_scope()
returns trigger language plpgsql
set search_path = pg_catalog, access_private
as $$
declare role_scope text; role_department text;
begin
 if tg_op='INSERT' or new.account_id is distinct from old.account_id then
  if new.account_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     or not access_private.account_exists(new.account_id::uuid) then
   raise exception 'Assigned account does not exist in Supabase Auth';
  end if;
 end if;
 select scope,department_id into role_scope,role_department from access_private.roles where id=new.role_id;
 if not found then raise exception 'Role does not exist'; end if;
 if role_scope='global' and new.department_id is not null then raise exception 'Global role assignments cannot have a department'; end if;
 if role_scope='department' and new.department_id is distinct from role_department then raise exception 'Assignment department must match role department'; end if;
 return new;
end;
$$;
create or replace function access_private.prevent_last_super_admin_revocation()
returns trigger language plpgsql
set search_path = pg_catalog, access_private
as $$
declare total integer;
begin
 if old.revoked_at is null and new.revoked_at is not null
   and exists(select 1 from access_private.role_capabilities c where c.role_id=old.role_id and c.capability_key='admin:permissions:supermanage') then
  perform pg_advisory_xact_lock(721344,1);
  select count(distinct a.account_id)::int into total from access_private.role_assignments a
   join access_private.role_capabilities c on c.role_id=a.role_id
   where a.revoked_at is null and c.capability_key='admin:permissions:supermanage';
  if coalesce(total,0)<=1 then raise exception 'Cannot revoke the last active root administrator'; end if;
 end if;
 return new;
end;
$$;
revoke all on function access_private.guard_role_assignment_scope() from public,anon,authenticated;
revoke all on function access_private.prevent_last_super_admin_revocation() from public,anon,authenticated;
grant execute on function access_private.guard_role_assignment_scope() to barkalmo_backend;
grant execute on function access_private.prevent_last_super_admin_revocation() to barkalmo_backend;
drop trigger if exists access_last_super_admin_guard on access_private.role_assignments;
create trigger access_last_super_admin_guard before update of revoked_at on access_private.role_assignments for each row execute function access_private.prevent_last_super_admin_revocation();
