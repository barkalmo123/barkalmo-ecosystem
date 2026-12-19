-- Offline Company device registry: central identity/security DB only; never HR.
create table if not exists identity_private.offline_company_devices (
 device_id uuid primary key,
 account_id text not null references identity_private.accounts(id) on delete restrict,
 public_key_pem text not null check (length(public_key_pem) between 80 and 4096),
 key_fingerprint text not null check (key_fingerprint ~ '^[a-f0-9]{64}$'),
 platform text not null check (platform in ('windows','macos','linux','android','web')),
 architecture text not null check (length(architecture) between 1 and 40),
 device_label text not null check (length(device_label) between 1 and 80),
 release_id text not null check (length(release_id) between 1 and 100),
 state text not null default 'pending_approval' check (state in ('pending_approval','approved','rejected','suspended','revoked')),
 credential_hash text check (credential_hash is null or credential_hash ~ '^[a-f0-9]{64}$'),
 requested_at timestamptz not null default now(),
 approved_at timestamptz,
 updated_at timestamptz not null default now(),
 last_seen_at timestamptz,
 decided_by text,
 decision_reason text,
 unique(account_id,key_fingerprint),
 check ((state='approved' and credential_hash is not null and approved_at is not null)
     or (state<>'approved' and (credential_hash is null or state in ('suspended','revoked'))))
);
create index if not exists offline_company_devices_account_idx on identity_private.offline_company_devices(account_id,requested_at desc);
create index if not exists offline_company_devices_pending_idx on identity_private.offline_company_devices(requested_at) where state='pending_approval';

alter table identity_private.offline_company_devices enable row level security;
revoke all on identity_private.offline_company_devices from public,anon,authenticated;
grant select,insert,update on identity_private.offline_company_devices to barkalmo_backend;
create policy offline_company_devices_backend_all on identity_private.offline_company_devices
 for all to barkalmo_backend using (true) with check (true);

insert into access_private.capability_catalog(capability_key,label,category,assignable) values
 ('offline-company:access','Access Offline Company System','offline-company',true),
 ('offline-company:device:enroll','Enroll an Offline Company device','offline-company',true),
 ('offline-company:device:self:read','View own Offline Company devices','offline-company',true),
 ('offline-company:devices:manage','Approve and manage Offline Company devices','offline-company',false)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;

create or replace function identity_private.reject_offline_device_audit_mutation()
returns trigger language plpgsql security definer
set search_path=pg_catalog
as $$ begin raise exception 'Offline Company device security events are append-only'; end; $$;
drop trigger if exists offline_company_device_events_immutable on identity_private.account_security_events;
create trigger offline_company_device_events_immutable
before update or delete on identity_private.account_security_events
for each row when (old.action like 'offline_company.device.%')
execute function identity_private.reject_offline_device_audit_mutation();
