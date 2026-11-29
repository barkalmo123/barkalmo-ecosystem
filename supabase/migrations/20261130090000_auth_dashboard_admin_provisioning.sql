-- Dashboard-provisioned Auth users receive a limited, revocable admin role.
-- Marker must be set in Supabase Auth user metadata at creation:
-- {"barkalmo_provisioning_source":"supabase_dashboard"} (in protected app_metadata, not user_metadata)
begin;

create unique index if not exists roles_role_key_unique on access_private.roles(role_key);

insert into access_private.roles(role_key,name,description,scope,system_managed)
values(
  'admin',
  'Administrator',
  'Limited administrator workspace access for accounts provisioned manually through the Supabase Auth dashboard. Superadmins can revoke this role.',
  'global',
  false
)
on conflict (role_key) do nothing;

insert into access_private.role_capabilities(role_id,capability_key)
select r.id,c.capability_key
from access_private.roles r
cross join (values
  ('admin:dashboard:read'),
  ('admin:accounts:read'),
  ('admin:audit:read')
) as c(capability_key)
where r.role_key='admin'
on conflict do nothing;

create or replace function identity_private.sync_auth_user_account()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'identity_private', 'access_private'
as $function$
declare
  display_name_value text;
  provisioned_from_dashboard boolean;
  target_role_key text;
begin
  display_name_value := coalesce(
    nullif(btrim(new.raw_user_meta_data->>'display_name'),''),
    split_part(new.email,'@',1)
  );

  insert into identity_private.accounts(id,email,display_name,status,created_at,verified_at)
  values(
    new.id::text, lower(new.email), left(display_name_value,100),
    case when new.email_confirmed_at is null then 'invited' else 'active' end,
    coalesce(new.created_at,now()), new.email_confirmed_at
  )
  on conflict(id) do update set
    email=excluded.email,
    display_name=case
      when identity_private.accounts.display_name='' then excluded.display_name
      else identity_private.accounts.display_name end,
    status=case
      when identity_private.accounts.status='invited' and excluded.verified_at is not null
      then 'active' else identity_private.accounts.status end,
    verified_at=coalesce(excluded.verified_at,identity_private.accounts.verified_at),
    updated_at=now();

  insert into identity_private.external_identities(
    id,account_id,provider,provider_subject,linked_by,linked_at
  )
  values(
    'supabase-auth:'||new.id::text,new.id::text,'supabase-auth',
    new.id::text,'system:supabase-auth-projection',coalesce(new.created_at,now())
  )
  on conflict(provider,provider_subject) do nothing;

  if tg_op='INSERT' then
    provisioned_from_dashboard :=
      new.raw_app_meta_data->>'barkalmo_provisioning_source' = 'supabase_dashboard';
    target_role_key := case when provisioned_from_dashboard then 'admin' else 'customer' end;

    if not exists(
      select 1 from access_private.role_assignments a
      where a.account_id=new.id::text and a.revoked_at is null
    ) then
      insert into access_private.role_assignments(
        account_id,role_id,department_id,assigned_by,reason_hash,assigned_at
      )
      select
        new.id::text,r.id,null,
        case when target_role_key='admin'
          then 'system:supabase-dashboard-provisioning'
          else 'system:public-registration' end,
        encode(sha256(convert_to(target_role_key||':'||new.id::text,'UTF8')),'hex'),
        coalesce(new.created_at,now())
      from access_private.roles r
      where r.role_key=target_role_key
      on conflict do nothing;
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function identity_private.sync_auth_user_account() from public, anon, authenticated;
grant execute on function identity_private.sync_auth_user_account() to service_role;

commit;
