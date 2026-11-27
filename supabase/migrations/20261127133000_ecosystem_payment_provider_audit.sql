create table if not exists billing_private.payment_provider_audit (
 id uuid primary key default gen_random_uuid(),
 actor_account_id uuid not null,
 before_state jsonb not null,
 after_state jsonb not null,
 reason text not null check (length(trim(reason)) between 3 and 500),
 created_at timestamptz not null default now(),
 constraint payment_provider_audit_before_object check (jsonb_typeof(before_state)='object'),
 constraint payment_provider_audit_after_object check (jsonb_typeof(after_state)='object')
);
alter table billing_private.payment_provider_audit enable row level security;
alter table billing_private.payment_provider_audit force row level security;
revoke all on billing_private.payment_provider_audit from anon, authenticated;
