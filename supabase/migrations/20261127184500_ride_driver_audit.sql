create table if not exists ride_private.driver_audit_events (
 event_id uuid primary key,
 driver_account_id text not null,
 actor_account_id text not null,
 action text not null check (action in ('approved','rejected','suspended')),
 reason text not null,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists ride_driver_audit_recent_idx on ride_private.driver_audit_events(driver_account_id,created_at desc);
alter table ride_private.driver_audit_events enable row level security;
alter table ride_private.driver_audit_events force row level security;
revoke all on ride_private.driver_audit_events from public,anon,authenticated;
