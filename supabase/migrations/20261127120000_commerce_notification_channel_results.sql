alter table commerce.notification_outbox
 add column if not exists channel_delivery_results jsonb not null default '{}'::jsonb;
alter table commerce.notification_outbox
 add constraint notification_outbox_channel_delivery_results_object
 check (jsonb_typeof(channel_delivery_results)='object');
