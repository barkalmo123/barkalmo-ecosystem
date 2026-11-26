-- Every newly registered public identity starts with the least-privilege customer workspace.
-- The public account_type metadata is intentionally ignored; staff and authority roles remain invitation-only.
create or replace function identity_private.sync_auth_user_account()
returns trigger language plpgsql security definer
set search_path = pg_catalog, identity_private
as $$
declare display_name_value text;
begin
 display_name_value := coalesce(nullif(btrim(new.raw_user_meta_data->>'display_name'),''), split_part(new.email,'@',1));
 insert into identity_private.accounts(id,email,display_name,status,created_at,verified_at)
 values(new.id::text,lower(new.email),left(display_name_value,100),case when new.email_confirmed_at is null then 'invited' else 'active' end,coalesce(new.created_at,now()),new.email_confirmed_at)
 on conflict(id) do update set
  email=excluded.email,
  display_name=case when identity_private.accounts.display_name='' then excluded.display_name else identity_private.accounts.display_name end,
  status=case when identity_private.accounts.status='invited' and excluded.verified_at is not null then 'active' else identity_private.accounts.status end,
  verified_at=coalesce(excluded.verified_at,identity_private.accounts.verified_at),
  updated_at=now();

 if tg_op='INSERT' then
  insert into access_private.role_assignments(account_id,role_id,department_id,assigned_by,reason_hash,assigned_at)
  select new.id::text,r.id,null,'system:public-registration',
   encode(sha256(convert_to('public-registration:'||new.id::text,'UTF8')),'hex'),
   coalesce(new.created_at,now())
  from access_private.roles r
  where r.role_key='customer' and r.system_managed=false
   and not exists(select 1 from access_private.role_assignments a where a.account_id=new.id::text and a.revoked_at is null)
  on conflict do nothing;
 end if;
 return new;
end;
$$;

-- Safely provision only the least-privilege customer role for any existing Auth identity
-- that has no active role. Existing staff and super-admin assignments are left untouched.
insert into access_private.role_assignments(account_id,role_id,department_id,assigned_by,reason_hash,assigned_at)
select a.id,r.id,null,'system:public-registration',
 encode(sha256(convert_to('public-registration:'||a.id,'UTF8')),'hex'),now()
from identity_private.accounts a
join access_private.roles r on r.role_key='customer' and r.system_managed=false
where not exists(select 1 from access_private.role_assignments existing_assignment where existing_assignment.account_id=a.id and existing_assignment.revoked_at is null)
on conflict do nothing;
