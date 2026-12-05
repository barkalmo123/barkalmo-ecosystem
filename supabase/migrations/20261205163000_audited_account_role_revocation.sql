-- Audited, reversible role-assignment revocation. Employment/account records remain intact.
create or replace function access_private.revoke_role_assignment(
 p_assignment_id uuid,
 p_actor_id text,
 p_reason text
) returns table(assignment_id uuid, account_id text, role_key text, revoked_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, access_private, identity_private
as $$
declare
 assignment_row access_private.role_assignments%rowtype;
 role_key_value text;
 revoked_time timestamptz := clock_timestamp();
 root_admin_count integer;
begin
 if p_assignment_id is null or p_actor_id is null or length(btrim(p_actor_id)) < 3
    or p_reason is null or length(btrim(p_reason)) < 3 or length(p_reason) > 500 then
  raise exception 'Invalid role revocation request' using errcode = '22023';
 end if;

 select a.* into assignment_row
 from access_private.role_assignments a
 where a.id = p_assignment_id and a.revoked_at is null
 for update;

 if not found then
  raise exception 'Active role assignment not found' using errcode = 'P0002';
 end if;

 select r.role_key into role_key_value
 from access_private.roles r where r.id = assignment_row.role_id;

 if exists (
  select 1
  from access_private.role_capabilities rc
  where rc.role_id = assignment_row.role_id
    and rc.capability_key = 'admin:permissions:supermanage'
 ) then
  select count(distinct a.account_id)::integer into root_admin_count
  from access_private.role_assignments a
  join access_private.role_capabilities rc on rc.role_id = a.role_id
  join identity_private.accounts i on i.id = a.account_id
  where a.revoked_at is null
    and i.status = 'active'
    and rc.capability_key = 'admin:permissions:supermanage';
  if root_admin_count <= 1 then
   raise exception 'The last active root administrator cannot be removed' using errcode = '23514';
  end if;
 end if;

 update access_private.role_assignments a
 set revoked_at = revoked_time,
     revoked_by = p_actor_id,
     revoke_reason_hash = encode(sha256(convert_to(btrim(p_reason), 'UTF8')), 'hex')
 where a.id = assignment_row.id and a.revoked_at is null;

 if not found then
  raise exception 'Role assignment changed; refresh and retry' using errcode = '40001';
 end if;

 insert into identity_private.account_security_events(
  account_id, actor_id, action, reason, metadata, before_state, after_state, occurred_at
 ) values (
  assignment_row.account_id, p_actor_id, 'identity.account.role_revoked', btrim(p_reason),
  jsonb_build_object('assignmentId', assignment_row.id, 'roleKey', role_key_value,
                     'departmentId', assignment_row.department_id),
  jsonb_build_object('roleKey', role_key_value, 'active', true),
  jsonb_build_object('roleKey', role_key_value, 'active', false),
  revoked_time
 );

 return query select assignment_row.id, assignment_row.account_id, role_key_value, revoked_time;
end;
$$;

revoke all on function access_private.revoke_role_assignment(uuid, text, text) from public, anon, authenticated;
grant execute on function access_private.revoke_role_assignment(uuid, text, text) to barkalmo_backend;

comment on function access_private.revoke_role_assignment(uuid, text, text) is
 'Revokes one active account role assignment, records actor/reason hash and security audit, and prevents removal of the last active root administrator.';
