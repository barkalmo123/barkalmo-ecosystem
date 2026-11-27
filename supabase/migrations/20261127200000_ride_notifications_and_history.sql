create table if not exists ride_private.ride_notifications (
  notification_id uuid primary key,
  recipient_account_id text not null,
  ride_id uuid not null references ride_private.ride_requests(ride_id) on delete restrict,
  event_id uuid not null references ride_private.ride_events(event_id) on delete restrict,
  notification_type text not null check (notification_type in ('ride_requested','driver_assigned','trip_status_changed')),
  title text not null,
  message text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique(recipient_account_id,event_id)
);
create index if not exists ride_notifications_inbox_idx
  on ride_private.ride_notifications(recipient_account_id,created_at desc)
  where read_at is null;
alter table ride_private.ride_notifications enable row level security;
alter table ride_private.ride_notifications force row level security;
revoke all on ride_private.ride_notifications from public, anon, authenticated;

create or replace function ride_private.enqueue_ride_event_notifications()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, ride_private
as $$
declare
  customer_id text;
  driver_id text;
  notification_title text;
  notification_message text;
  notification_kind text;
begin
  select customer_account_id,driver_account_id
    into customer_id,driver_id
    from ride_private.ride_requests where ride_id=new.ride_id;

  if new.event_type='requested' then
    notification_title := 'Ride request received';
    notification_message := 'Your ride request has been received and is awaiting dispatch.';
    notification_kind := 'ride_requested';
  elsif new.event_type='assigned' then
    notification_title := 'Driver assigned';
    notification_message := 'A verified driver has been assigned to your ride.';
    notification_kind := 'driver_assigned';
  else
    notification_title := 'Ride status updated';
    notification_message := 'Your ride status is now ' || replace(coalesce(new.next_status,'updated'),'_',' ') || '.';
    notification_kind := 'trip_status_changed';
  end if;

  if customer_id is not null then
    insert into ride_private.ride_notifications
      (notification_id,recipient_account_id,ride_id,event_id,notification_type,title,message)
    values
      (gen_random_uuid(),customer_id,new.ride_id,new.event_id,notification_kind,notification_title,notification_message)
    on conflict(recipient_account_id,event_id) do nothing;
  end if;

  if driver_id is not null and new.event_type in ('assigned','status_changed') then
    insert into ride_private.ride_notifications
      (notification_id,recipient_account_id,ride_id,event_id,notification_type,title,message)
    values
      (gen_random_uuid(),driver_id,new.ride_id,new.event_id,notification_kind,
       case when new.event_type='assigned' then 'New trip assigned' else 'Trip status updated' end,
       case when new.event_type='assigned' then 'A new ride has been assigned to you.' else 'The trip status is now ' || replace(coalesce(new.next_status,'updated'),'_',' ') || '.' end)
    on conflict(recipient_account_id,event_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists ride_event_notification_enqueue on ride_private.ride_events;
create trigger ride_event_notification_enqueue
after insert on ride_private.ride_events
for each row execute function ride_private.enqueue_ride_event_notifications();

revoke all on function ride_private.enqueue_ride_event_notifications() from public, anon, authenticated;
