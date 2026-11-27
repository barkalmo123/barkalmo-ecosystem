create table if not exists academy_private.certificate_events (
 id uuid primary key default gen_random_uuid(),
 certificate_id uuid not null references academy_private.certificates(id) on delete restrict,
 enrollment_id uuid not null references academy_private.enrollments(id) on delete restrict,
 actor_account_id uuid not null,
 event_type text not null check (event_type in ('revoked')),
 reason text not null check (length(trim(reason)) between 8 and 1000),
 created_at timestamptz not null default now()
);
create index if not exists academy_certificate_events_certificate_idx
 on academy_private.certificate_events(certificate_id,created_at desc);
alter table academy_private.certificate_events enable row level security;
alter table academy_private.certificate_events force row level security;
revoke all on academy_private.certificate_events from anon, authenticated;
