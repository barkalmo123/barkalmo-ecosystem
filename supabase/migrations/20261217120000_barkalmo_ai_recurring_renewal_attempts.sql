-- Durable, idempotent ledger for opt-in Barkalmo AI recurring card renewals.
-- The worker remains disabled unless BARKALMO_AI_RECURRING_CHARGES_ENABLED=true.
create table if not exists ai_billing_private.subscription_renewal_attempts (
  attempt_id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  subscription_id uuid not null references ai_billing_private.account_subscriptions(subscription_id) on delete cascade,
  authorization_id uuid not null references ai_billing_private.card_authorizations(authorization_id),
  period_end timestamptz not null,
  attempt_number smallint not null check (attempt_number between 1 and 5),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  provider_reference text not null unique,
  status text not null check (status in ('reserved','processing','pending','challenge_required','succeeded','failed')),
  submitted_at timestamptz,
  locked_at timestamptz,
  next_attempt_at timestamptz,
  authorization_url text,
  provider_transaction_id text,
  paid_at timestamptz,
  failure_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(subscription_id, period_end, attempt_number)
);
create index if not exists ai_subscription_renewal_due
  on ai_billing_private.subscription_renewal_attempts(status, next_attempt_at, period_end)
  where status in ('reserved','pending','challenge_required','failed','processing');
create index if not exists ai_subscription_renewal_account
  on ai_billing_private.subscription_renewal_attempts(account_id, created_at desc);

alter table ai_billing_private.subscription_renewal_attempts enable row level security;
revoke all on ai_billing_private.subscription_renewal_attempts from anon, authenticated;
grant select, insert, update, delete on ai_billing_private.subscription_renewal_attempts to service_role;
