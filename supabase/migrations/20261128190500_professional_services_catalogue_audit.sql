create table if not exists professional_services_private.service_catalogue_events (
 id uuid primary key default gen_random_uuid(),
 service_key text not null references professional_services_private.service_catalogue(service_key) on delete restrict,
 actor_account_id text not null,
 event_type text not null check(event_type in ('service_enabled','service_disabled')),
 previous_active boolean not null,
 next_active boolean not null,
 reason text not null check(length(reason) between 12 and 1000),
 created_at timestamptz not null default now()
);
create index if not exists professional_service_catalogue_events_idx
 on professional_services_private.service_catalogue_events(service_key,created_at desc);
alter table professional_services_private.service_catalogue_events enable row level security;
alter table professional_services_private.service_catalogue_events force row level security;
revoke all on professional_services_private.service_catalogue_events from public,anon,authenticated;
grant select,insert on professional_services_private.service_catalogue_events to barkalmo_backend;
drop policy if exists professional_services_catalogue_events_backend on professional_services_private.service_catalogue_events;
create policy professional_services_catalogue_events_backend on professional_services_private.service_catalogue_events
 for all to barkalmo_backend using(true) with check(true);
