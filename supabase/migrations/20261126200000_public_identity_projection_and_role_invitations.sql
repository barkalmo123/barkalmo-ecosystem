-- Keep the central identity projection synchronized with Supabase Auth users.
-- The trigger stores identity metadata only; authorization remains in access_private.role_assignments.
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
 return new;
end;
$$;
revoke all on function identity_private.sync_auth_user_account() from public,anon,authenticated;
drop trigger if exists identity_sync_auth_user_account on auth.users;
create trigger identity_sync_auth_user_account after insert or update of email,email_confirmed_at,raw_user_meta_data on auth.users
for each row execute function identity_private.sync_auth_user_account();

-- Backfill already-registered public customers and business clients.
insert into identity_private.accounts(id,email,display_name,status,created_at,verified_at)
select u.id::text,lower(u.email),left(coalesce(nullif(btrim(u.raw_user_meta_data->>'display_name'),''),split_part(u.email,'@',1)),100),
 case when u.email_confirmed_at is null then 'invited' else 'active' end,
 coalesce(u.created_at,now()),u.email_confirmed_at
from auth.users u
where u.email is not null
on conflict(id) do update set
 email=excluded.email,
 verified_at=coalesce(excluded.verified_at,identity_private.accounts.verified_at),
 updated_at=now();

alter table identity_private.invitations
 add column if not exists invited_role_id uuid references access_private.roles(id) on delete restrict,
 add column if not exists invited_department_id text,
 add column if not exists invitation_kind text not null default 'account'
  check (invitation_kind in ('account','role'));
alter table identity_private.invitations
 add constraint identity_invitation_role_shape check (
  (invitation_kind='account' and invited_role_id is null and invited_department_id is null)
  or (invitation_kind='role' and invited_role_id is not null)
 );
create index if not exists identity_invitation_role_idx on identity_private.invitations(invited_role_id) where invitation_kind='role';

-- A role invitation only adds the approved role to the matching existing identity.
-- It never creates another Auth user and never changes an active user's account ID.
create or replace function identity_private.accept_invitation(
 p_token_hash text,p_subject text,p_email text,p_identity_id text,p_accepted_at timestamptz
) returns table(id text,email text,display_name text,status text,created_at timestamptz,last_seen_at timestamptz,verified_at timestamptz,updated_at timestamptz)
language plpgsql security definer
set search_path = pg_catalog, identity_private, access_private
as $$
declare inv identity_private.invitations%rowtype; acct identity_private.accounts%rowtype; role_row access_private.roles%rowtype;
begin
 select * into inv from identity_private.invitations
 where token_hash=p_token_hash and status='pending' and expires_at>p_accepted_at
 for update;
 if not found then return; end if;
 select * into acct from identity_private.accounts
 where id=inv.account_id and lower(email)=lower(p_email)
 and status in ('active','invited') for update;
 if not found then return; end if;
 if inv.invitation_kind='role' then
  select * into role_row from access_private.roles where id=inv.invited_role_id;
  if not found or role_row.system_managed then return; end if;
  if role_row.scope='department' and inv.invited_department_id is distinct from role_row.department_id then return; end if;
  if role_row.scope='global' and inv.invited_department_id is not null then return; end if;
  insert into access_private.role_assignments(account_id,role_id,department_id,assigned_by,reason_hash,assigned_at)
  values(acct.id,role_row.id,inv.invited_department_id,inv.created_by,encode(sha256(convert_to('invitation:'||inv.id,'UTF8')),'hex'),p_accepted_at)
  on conflict do nothing;
 end if;
 update identity_private.invitations set status='accepted',consumed_by=p_subject,consumed_at=p_accepted_at where id=inv.id;
 update identity_private.accounts set status='active',verified_at=coalesce(verified_at,p_accepted_at),updated_at=p_accepted_at
 where identity_private.accounts.id=acct.id and identity_private.accounts.status='invited'
 returning * into acct;
 if not found then select * into acct from identity_private.accounts where identity_private.accounts.id=inv.account_id; end if;
 insert into identity_private.external_identities(id,account_id,provider,provider_subject,linked_by,linked_at)
 values(p_identity_id,acct.id,'supabase-auth',p_subject,p_subject,p_accepted_at)
 on conflict(provider,provider_subject) do nothing;
 return query select acct.id,acct.email,acct.display_name,acct.status,acct.created_at,acct.last_seen_at,acct.verified_at,acct.updated_at;
end;
$$;
revoke all on function identity_private.accept_invitation(text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function identity_private.accept_invitation(text,text,text,text,timestamptz) to barkalmo_backend;
