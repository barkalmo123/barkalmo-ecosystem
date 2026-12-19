-- One-time first-launch activation keys for Offline Company installations.
-- Raw activation keys are returned only at issuance and are never persisted.
-- Keys are bound to an account and release; optional platform binding narrows use.
create table if not exists identity_private.offline_company_activation_keys (
 activation_key_id uuid primary key,
 account_id text not null references identity_private.accounts(id) on delete restrict,
 release_id text not null check (length(release_id) between 1 and 100),
 platform text check (platform is null or platform in ('windows','macos','linux','android','web')),
 key_hash text not null unique check (key_hash ~ '^[a-f0-9]{64}$'),
 state text not null default 'issued' check (state in ('issued','consumed','revoked')),
 issued_by text not null references identity_private.accounts(id) on delete restrict,
 issued_at timestamptz not null default now(),
 expires_at timestamptz not null,
 consumed_at timestamptz,
 consumed_by_device_id uuid references identity_private.offline_company_devices(device_id) on delete restrict,
 revoked_at timestamptz,
 check (expires_at > issued_at),
 check ((state='consumed' and consumed_at is not null and consumed_by_device_id is not null)
     or (state<>'consumed' and consumed_at is null and consumed_by_device_id is null)),
 check ((state='revoked' and revoked_at is not null) or (state<>'revoked' and revoked_at is null))
);
create index if not exists offline_company_activation_account_idx
 on identity_private.offline_company_activation_keys(account_id,issued_at desc);
create index if not exists offline_company_activation_live_idx
 on identity_private.offline_company_activation_keys(expires_at)
 where state='issued';

alter table identity_private.offline_company_activation_keys enable row level security;
revoke all on identity_private.offline_company_activation_keys from public,anon,authenticated;
grant select,insert,update on identity_private.offline_company_activation_keys to barkalmo_backend;
create policy offline_company_activation_backend_all on identity_private.offline_company_activation_keys
 for all to barkalmo_backend using (true) with check (true);

-- Activation-key lifecycle events share the central append-only security audit stream.
drop trigger if exists offline_company_activation_events_immutable on identity_private.account_security_events;
create trigger offline_company_activation_events_immutable
before update or delete on identity_private.account_security_events
for each row when (old.action like 'offline_company.activation_key.%')
execute function identity_private.reject_offline_device_audit_mutation();
