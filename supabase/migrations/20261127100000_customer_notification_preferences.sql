create table if not exists commerce.customer_notification_preferences (
  account_id text primary key,
  marketing_email_enabled boolean not null default false,
  sms_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  phone_e164 text,
  updated_at timestamptz not null default now(),
  constraint customer_notification_preferences_phone_e164_check
    check (phone_e164 is null or phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'),
  constraint customer_notification_preferences_sms_phone_check
    check (not sms_enabled or phone_e164 is not null),
  constraint customer_notification_preferences_whatsapp_phone_check
    check (not whatsapp_enabled or phone_e164 is not null)
);
alter table commerce.customer_notification_preferences enable row level security;
alter table commerce.customer_notification_preferences force row level security;
revoke all on commerce.customer_notification_preferences from public, anon, authenticated;
grant select, insert, update on commerce.customer_notification_preferences to barkalmo_backend;
drop policy if exists commerce_customer_notification_preferences_backend_all on commerce.customer_notification_preferences;
create policy commerce_customer_notification_preferences_backend_all
  on commerce.customer_notification_preferences for all to barkalmo_backend
  using (true) with check (true);
