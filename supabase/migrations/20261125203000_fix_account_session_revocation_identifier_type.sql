create or replace function identity_private.revoke_account_sessions(p_account_id text,p_revoked_by uuid,p_reason text)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
 v_user_id uuid;
 v_count integer;
begin
 if p_reason not in ('account_suspended','account_closed','security_reset') then
  raise exception 'Invalid session revocation reason';
 end if;
 select ei.provider_subject::uuid into v_user_id
 from identity_private.external_identities ei
 where ei.account_id=p_account_id and ei.provider='supabase-auth'
 order by ei.active desc,ei.linked_at desc
 limit 1;
 if v_user_id is null then return 0; end if;
 insert into identity_private.revoked_auth_sessions(session_id,user_id,revoked_by,reason)
 select s.id,s.user_id,p_revoked_by,p_reason
 from auth.sessions s
 where s.user_id=v_user_id
 on conflict(session_id) do nothing;
 get diagnostics v_count = row_count;
 return v_count;
end;
$function$;
revoke all on function identity_private.revoke_account_sessions(text,uuid,text) from public,anon,authenticated;
grant execute on function identity_private.revoke_account_sessions(text,uuid,text) to barkalmo_backend;
