-- One-time device proof-of-possession challenges. Raw challenges are never persisted.
create table if not exists identity_private.offline_company_device_challenges (
 challenge_id uuid primary key,
 device_id uuid not null references identity_private.offline_company_devices(device_id) on delete cascade,
 challenge_hash text not null check (challenge_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz not null,
 consumed_at timestamptz,
 created_at timestamptz not null default now(),
 check (expires_at > created_at),
 check (consumed_at is null or consumed_at >= created_at)
);
create index if not exists offline_company_device_challenges_expiry_idx
 on identity_private.offline_company_device_challenges(expires_at);
alter table identity_private.offline_company_device_challenges enable row level security;
revoke all on identity_private.offline_company_device_challenges from public,anon,authenticated;
grant select,insert,update,delete on identity_private.offline_company_device_challenges to barkalmo_backend;
create policy offline_company_device_challenges_backend_all
 on identity_private.offline_company_device_challenges for all to barkalmo_backend
 using (true) with check (true);
