-- Optional face authentication storage. Backend-only; never expose biometric material to clients.
create table if not exists identity_private.face_auth_challenges (
 challenge_id uuid primary key,
 purpose text not null check(purpose in ('face-enrollment','face-sign-in')),
 account_id text references identity_private.accounts(id) on delete cascade,
 nonce_envelope text not null check(length(nonce_envelope) between 20 and 8192),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 consumed_at timestamptz,
 check((purpose='face-enrollment' and account_id is not null) or (purpose='face-sign-in' and account_id is null)),
 check(expires_at>created_at),
 check(consumed_at is null or consumed_at>=created_at)
);
create index if not exists face_auth_challenges_expiry_idx on identity_private.face_auth_challenges(expires_at);
create index if not exists face_auth_challenges_account_idx on identity_private.face_auth_challenges(account_id,created_at desc) where account_id is not null;
create table if not exists identity_private.face_auth_credentials (
 credential_id uuid primary key default gen_random_uuid(),
 account_id text not null references identity_private.accounts(id) on delete cascade,
 template_envelope text not null check(length(template_envelope) between 20 and 8192),
 provider_id text not null check(length(provider_id) between 1 and 128),
 consent_version text not null check(length(consent_version) between 1 and 80),
 consented_at timestamptz not null,
 enrolled_at timestamptz not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 revoked_at timestamptz
);
create unique index if not exists face_auth_one_active_credential_per_account on identity_private.face_auth_credentials(account_id) where revoked_at is null;
create index if not exists face_auth_credentials_account_history_idx on identity_private.face_auth_credentials(account_id,created_at desc);
alter table identity_private.face_auth_challenges enable row level security;
alter table identity_private.face_auth_credentials enable row level security;
revoke all on identity_private.face_auth_challenges,identity_private.face_auth_credentials from public,anon,authenticated;
grant select,insert,update,delete on identity_private.face_auth_challenges to barkalmo_backend;
grant select,insert,update,delete on identity_private.face_auth_credentials to barkalmo_backend;
create policy face_auth_challenges_backend_all on identity_private.face_auth_challenges for all to barkalmo_backend using(true) with check(true);
create policy face_auth_credentials_backend_all on identity_private.face_auth_credentials for all to barkalmo_backend using(true) with check(true);
