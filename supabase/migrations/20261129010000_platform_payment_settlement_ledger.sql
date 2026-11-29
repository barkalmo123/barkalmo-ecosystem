-- Add controlled payout/settlement records to the central payment bridge.
alter table billing_private.platform_payment_intents
 add constraint platform_payment_intents_gross_split_ck check (fee_amount_minor + net_amount_minor = gross_amount_minor);
create table if not exists billing_private.platform_payment_settlements (
 settlement_id uuid primary key default gen_random_uuid(),
 intent_id uuid not null references billing_private.platform_payment_intents(intent_id),
 payee_type text not null check(payee_type in ('merchant','tenant')),
 payee_id text not null,
 amount_minor bigint not null check(amount_minor > 0),
 currency char(3) not null default 'KES' check(currency ~ '^[A-Z]{3}$'),
 payout_provider text not null check(payout_provider in ('mpesa_b2c','bank_transfer','paystack_transfer','manual')),
 payout_reference text,
 status text not null default 'queued' check(status in ('queued','approved','processing','settled','failed','reversed')),
 idempotency_key text not null unique,
 requested_by_account_id uuid,
 approved_by_account_id uuid,
 provider_payload_hash text,
 failure_code text,
 failure_note text,
 requested_at timestamptz not null default now(),
 approved_at timestamptz,
 settled_at timestamptz,
 updated_at timestamptz not null default now(),
 unique(intent_id,payee_type,payee_id)
);
create index if not exists platform_payment_settlements_status_idx on billing_private.platform_payment_settlements(status,requested_at);
create index if not exists platform_payment_settlements_payee_idx on billing_private.platform_payment_settlements(payee_type,payee_id,requested_at desc);
alter table billing_private.platform_payment_settlements enable row level security;
revoke all on billing_private.platform_payment_settlements from anon,authenticated;
grant select,insert,update,delete on billing_private.platform_payment_settlements to service_role;
