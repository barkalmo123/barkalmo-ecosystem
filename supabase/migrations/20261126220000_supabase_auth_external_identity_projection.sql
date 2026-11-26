-- Link every Supabase Auth subject to its single central Barkalmo account.
-- Without this projection, public customer signups cannot pass the gateway's active-identity guard.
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

 insert into identity_private.external_identities(id,account_id,provider,provider_subject,linked_by,linked_at)
 values('supabase-auth:'||new.id::text,new.id::text,'supabase-auth',new.id::text,'system:supabase-auth-projection',coalesce(new.created_at,now()))
 on conflict(provider,provider_subject) do nothing;

 if tg_op='INSERT' then
  insert into access_private.role_assignments(account_id,role_id,department_id,assigned_by,reason_hash,assigned_at)
  select new.id::text,r.id,null,'system:public-registration',
   encode(sha256(convert_to('public-registration:'||new.id::text,'UTF8')),'hex'),coalesce(new.created_at,now())
  from access_private.roles r
  where r.role_key='customer' and r.system_managed=false
   and not exists(select 1 from access_private.role_assignments a where a.account_id=new.id::text and a.revoked_at is null)
  on conflict do nothing;
 end if;
 return new;
end;
$$;

-- Link pre-existing Auth users as well; unique provider subject prevents duplicate identity links.
insert into identity_private.external_identities(id,account_id,provider,provider_subject,linked_by,linked_at)
select 'supabase-auth:'||u.id::text,u.id::text,'supabase-auth',u.id::text,'system:supabase-auth-projection',coalesce(u.created_at,now())
from auth.users u
where u.email is not null
on conflict(provider,provider_subject) do nothing;
