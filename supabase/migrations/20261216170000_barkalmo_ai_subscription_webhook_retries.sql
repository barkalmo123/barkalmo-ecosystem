-- Retry queue metadata for Barkalmo AI subscription webhooks.
-- Additive follow-up migration; safe for environments where the billing schema already exists.
alter table ai_billing_private.webhook_inbox
  add column if not exists next_attempt_at timestamptz,
  add column if not exists locked_at timestamptz;

alter table ai_billing_private.webhook_inbox
  drop constraint if exists webhook_inbox_status_check;
alter table ai_billing_private.webhook_inbox
  add constraint webhook_inbox_status_check
  check (status in ('received','processing','processed','failed'));

create index if not exists ai_subscription_webhook_retry_queue
  on ai_billing_private.webhook_inbox(scope,next_attempt_at,received_at)
  where status in ('received','failed','processing');
