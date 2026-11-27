alter table ride_private.driver_profiles
  add column if not exists last_latitude double precision,
  add column if not exists last_longitude double precision,
  add column if not exists location_updated_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname='ride_driver_location_latitude_range' and conrelid='ride_private.driver_profiles'::regclass) then
    alter table ride_private.driver_profiles add constraint ride_driver_location_latitude_range check (last_latitude is null or last_latitude between -90 and 90);
  end if;
  if not exists (select 1 from pg_constraint where conname='ride_driver_location_longitude_range' and conrelid='ride_private.driver_profiles'::regclass) then
    alter table ride_private.driver_profiles add constraint ride_driver_location_longitude_range check (last_longitude is null or last_longitude between -180 and 180);
  end if;
end $$;
