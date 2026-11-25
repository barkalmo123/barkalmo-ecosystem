create table if not exists identity_private.revoked_auth_sessions (
 session_id uuid primary key,
 user_id uuid not null,
 revoked_at timestamptz not null default now(),
 revoked_by uuid,
 reason text not null check (reason in ('account_suspended','account_closed','security_reset')),
 created_at timestamptz not null default now()
);
create index if not exists revoked_auth_sessions_user_id_idx on identity_private.revoked_auth_sessions(user_id,revoked_at desc);
alter table identity_private.revoked_auth_sessions enable row level security;
revoke all on identity_private.revoked_auth_sessions from public, anon, authenticated;
grant select,insert on identity_private.revoked_auth_sessions to barkalmo_backend;
drop policy if exists backend_revoked_auth_sessions_access on identity_private.revoked_auth_sessions;
create policy backend_revoked_auth_sessions_access on identity_private.revoked_auth_sessions
 for all to barkalmo_backend using (true) with check (true);
grant usage on schema auth to barkalmo_backend;
grant select on auth.sessions to barkalmo_backend;
