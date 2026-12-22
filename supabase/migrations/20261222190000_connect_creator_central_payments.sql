-- Central settlement ledger for Barkalmo Connect creator subscriptions and payout requests.
create table if not exists billing_private.connect_creator_payment_requests (
 id uuid primary key default gen_random_uuid(),
 request_type text not null check(request_type in ('subscription','payout')),
 module text not null check(module='connect'),
 connect_request_id uuid not null,
 creator_subject uuid not null,
 subscriber_subject uuid,
 amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null,
 billing_interval text,
 idempotency_key text not null,
 provider_reference text unique,
 provider_account_id uuid,
 provider_plan_code text,
 provider_subscription_code text,
 subscription_token_ciphertext text,
 subscription_token_iv text,
 subscription_token_auth_tag text,
 checkout_url text,
 status text not null check(status in ('initialized','paid','failed','review','approved','processing','settled','rejected','cancelled')),
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(request_type,connect_request_id),
 unique(idempotency_key)
);
create index if not exists connect_creator_payment_subject_idx on billing_private.connect_creator_payment_requests(creator_subject,created_at desc);
create index if not exists connect_creator_payment_status_idx on billing_private.connect_creator_payment_requests(status,created_at);
create table if not exists billing_private.connect_creator_payment_events (
 id bigserial primary key,
 provider_reference text not null,
 event_type text not null,
 payload_hash text not null,
 received_at timestamptz not null default now(),
 unique(provider_reference,event_type,payload_hash)
);
revoke all on billing_private.connect_creator_payment_requests,billing_private.connect_creator_payment_events from public,anon,authenticated;
grant select,insert,update,delete on billing_private.connect_creator_payment_requests,billing_private.connect_creator_payment_events to service_role;
grant usage,select on sequence billing_private.connect_creator_payment_events_id_seq to service_role;

create table if not exists billing_private.connect_creator_subscription_plans (
 id uuid primary key default gen_random_uuid(),
 creator_subject uuid not null,
 amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null,
 billing_interval text not null check(billing_interval in ('weekly','monthly','yearly')),
 provider_account_id uuid not null,
 provider_plan_code text not null unique,
 created_at timestamptz not null default now(),
 unique(creator_subject,amount_minor,currency,billing_interval,provider_account_id)
);
revoke all on billing_private.connect_creator_subscription_plans from public,anon,authenticated;
grant select,insert,update,delete on billing_private.connect_creator_subscription_plans to service_role;
