create extension if not exists pgcrypto with schema extensions;

create schema if not exists audit_private;

create table if not exists audit_private.producer_registry (
  producer_id text primary key check (producer_id ~ '^[a-z0-9][a-z0-9._-]{1,79}$'),
  product_id text not null check (product_id ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  active boolean not null default true,
  key_version integer not null default 1 check (key_version > 0),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table if not exists audit_private.audit_chain_heads (
  singleton boolean primary key default true check (singleton),
  last_sequence bigint not null default 0,
  last_hash text,
  updated_at timestamptz not null default now()
);
insert into audit_private.audit_chain_heads(singleton) values (true)
on conflict (singleton) do nothing;

create table if not exists audit_private.audit_events (
  id uuid primary key default gen_random_uuid(),
  producer_id text not null references audit_private.producer_registry(producer_id),
  product_id text not null check (product_id ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  idempotency_key text not null check (length(idempotency_key) between 8 and 160),
  event_type text not null check (event_type ~ '^[a-z0-9][a-z0-9._-]{1,119}$'),
  category text not null check (category in ('identity','access','hr','finance','careers','commerce','security','system')),
  severity text not null check (severity in ('info','low','medium','high','critical')),
  actor_ref text,
  target_ref text,
  department_id text,
  summary text not null check (length(summary) between 1 and 240),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  chain_sequence bigint not null default 0,
  previous_hash text,
  event_hash text,
  unique (producer_id, idempotency_key)
);

create index if not exists audit_events_received_idx on audit_private.audit_events(received_at desc, id desc);
create index if not exists audit_events_product_idx on audit_private.audit_events(product_id, received_at desc);
create index if not exists audit_events_category_idx on audit_private.audit_events(category, received_at desc);
create index if not exists audit_events_severity_idx on audit_private.audit_events(severity, received_at desc);
create index if not exists audit_events_department_idx on audit_private.audit_events(department_id, received_at desc);

create or replace function audit_private.chain_audit_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, audit_private, extensions
as $$
declare
  head audit_private.audit_chain_heads%rowtype;
  canonical text;
begin
  select * into head from audit_private.audit_chain_heads where singleton = true for update;
  new.chain_sequence := head.last_sequence + 1;
  new.previous_hash := head.last_hash;
  canonical := concat_ws('|',
    coalesce(new.previous_hash, ''),
    new.id::text,
    new.producer_id,
    new.product_id,
    new.idempotency_key,
    new.event_type,
    new.category,
    new.severity,
    coalesce(new.actor_ref, ''),
    coalesce(new.target_ref, ''),
    coalesce(new.department_id, ''),
    new.summary,
    new.metadata::text,
    new.occurred_at::text,
    new.received_at::text,
    new.chain_sequence::text
  );
  new.event_hash := encode(extensions.digest(convert_to(canonical, 'UTF8'), 'sha256'), 'hex');
  update audit_private.audit_chain_heads
    set last_sequence = new.chain_sequence, last_hash = new.event_hash, updated_at = now()
    where singleton = true;
  return new;
end;
$$;

create or replace function audit_private.reject_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, audit_private
as $$
begin
  raise exception 'Audit events are append-only';
end;
$$;

drop trigger if exists audit_events_chain_insert on audit_private.audit_events;
create trigger audit_events_chain_insert
before insert on audit_private.audit_events
for each row execute function audit_private.chain_audit_event();

drop trigger if exists audit_events_immutable on audit_private.audit_events;
create trigger audit_events_immutable
before update or delete on audit_private.audit_events
for each row execute function audit_private.reject_audit_mutation();

alter table audit_private.producer_registry enable row level security;
alter table audit_private.audit_chain_heads enable row level security;
alter table audit_private.audit_events enable row level security;

revoke all on schema audit_private from public, anon, authenticated;
revoke all on all tables in schema audit_private from public, anon, authenticated;
grant usage on schema audit_private to service_role;
grant select, insert on audit_private.audit_events to service_role;
grant select, insert, update on audit_private.producer_registry to service_role;
grant select, insert, update on audit_private.audit_chain_heads to service_role;
grant usage, select on all sequences in schema audit_private to service_role;

comment on schema audit_private is 'Private Barkalmo Ecosystem append-only audit and security event storage. Backend service role only.';
comment on table audit_private.audit_events is 'Privacy-minimized, append-only, hash-chained cross-product audit events. No CVs, salary amounts, bank details, credentials or raw PII.';
