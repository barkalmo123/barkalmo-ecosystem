create schema if not exists ride_private;

create table if not exists ride_private.ride_requests (
  ride_id uuid primary key,
  customer_account_id text not null,
  driver_account_id text,
  pickup_label text not null,
  pickup_latitude numeric(9,6),
  pickup_longitude numeric(9,6),
  destination_label text not null,
  destination_latitude numeric(9,6),
  destination_longitude numeric(9,6),
  passenger_count integer not null default 1 check (passenger_count between 1 and 8),
  customer_note text,
  status text not null default 'requested' check (status in ('requested','assigned','accepted','driver_arriving','in_progress','completed','cancelled')),
  currency char(3) not null default 'KES',
  fare_amount numeric(12,2),
  fare_breakdown jsonb,
  requested_at timestamptz not null default now(),
  assigned_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint ride_fare_nonnegative check (fare_amount is null or fare_amount >= 0),
  constraint ride_pickup_latitude check (pickup_latitude is null or pickup_latitude between -90 and 90),
  constraint ride_pickup_longitude check (pickup_longitude is null or pickup_longitude between -180 and 180),
  constraint ride_destination_latitude check (destination_latitude is null or destination_latitude between -90 and 90),
  constraint ride_destination_longitude check (destination_longitude is null or destination_longitude between -180 and 180)
);
create index if not exists ride_requests_customer_recent_idx on ride_private.ride_requests(customer_account_id, requested_at desc);
create index if not exists ride_requests_driver_status_idx on ride_private.ride_requests(driver_account_id, status, requested_at desc);
create index if not exists ride_requests_dispatch_queue_idx on ride_private.ride_requests(status, requested_at) where status in ('requested','assigned');
create table if not exists ride_private.ride_events (
  event_id uuid primary key,
  ride_id uuid not null references ride_private.ride_requests(ride_id) on delete restrict,
  actor_account_id text not null,
  event_type text not null check (event_type in ('requested','assigned','status_changed','fare_recorded')),
  previous_status text,
  next_status text,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists ride_events_ride_recent_idx on ride_private.ride_events(ride_id,created_at desc);
alter table ride_private.ride_requests enable row level security;
alter table ride_private.ride_requests force row level security;
alter table ride_private.ride_events enable row level security;
alter table ride_private.ride_events force row level security;
revoke all on schema ride_private from public, anon, authenticated;
revoke all on all tables in schema ride_private from public, anon, authenticated;
