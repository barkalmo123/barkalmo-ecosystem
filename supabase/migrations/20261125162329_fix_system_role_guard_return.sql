create or replace function access_private.protect_system_role()
returns trigger language plpgsql
set search_path = pg_catalog, access_private
as $$
declare role_id_value uuid; managed boolean;
begin
 if tg_table_name='roles' then
  if old.system_managed then raise exception 'System-managed roles cannot be changed'; end if;
  return new;
 end if;
 role_id_value=coalesce(old.role_id,new.role_id);
 select system_managed into managed from access_private.roles where id=role_id_value;
 if managed then raise exception 'System-managed role capabilities cannot be changed'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$$;
