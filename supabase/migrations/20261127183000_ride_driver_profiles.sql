create table if not exists ride_private.driver_profiles (
  driver_account_id text primary key,
  display_name text not null check (length(btrim(display_name)) between 2 and 100),
  phone_number text not null check (length(btrim(phone_number)) between 7 and 24),
  vehicle_make_model text not null check (length(btrim(vehicle_make_model)) between 2 and 100),
  vehicle_registration text not null check (length(btrim(vehicle_registration)) between 2 and 24),
  vehicle_category text not null check (vehicle_category in ('motorcycle','saloon','suv','van')),
  verification_status text not null default 'pending' check (verification_status in ('pending','approved','rejected','suspended')),
  availability_status text not null default 'offline' check (availability_status in ('offline','available','busy')),
  approved_by_account_id text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists ride_driver_vehicle_registration_unique on ride_private.driver_profiles(upper(vehicle_registration));
create index if not exists ride_driver_available_idx on ride_private.driver_profiles(vehicle_category,updated_at desc) where verification_status='approved' and availability_status='available';
alter table ride_private.driver_profiles enable row level security;
alter table ride_private.driver_profiles force row level security;
revoke all on ride_private.driver_profiles from public,anon,authenticated;
