create schema if not exists identity_private;

create table identity_private.accounts (
  id text primary key check (length(id) between 3 and 128),
  email text not null check (length(email) between 3 and 254),
  display_name text not null check (length(display_name) between 1 and 100),
  status text not null check (status in ('invited','active','suspended','closed')),
  created_at timestamptz not null default now(),
  created_by text,
  updated_at timestamptz,
  last_seen_at timestamptz,
  verified_at timestamptz
);
create unique index identity_accounts_email_lower_unique on identity_private.accounts(lower(email));

create table identity_private.invitations (
  id text primary key check (length(id) between 3 and 128),
  account_id text not null references identity_private.accounts(id) on delete restrict,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  expires_at timestamptz not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  consumed_by text,
  consumed_at timestamptz,
  check ((status='accepted' and consumed_by is not null and consumed_at is not null)
      or (status<>'accepted' and consumed_by is null and consumed_at is null))
);
create index identity_invitations_account_idx on identity_private.invitations(account_id,created_at desc);
create index identity_invitations_pending_expiry_idx on identity_private.invitations(expires_at) where status='pending';

create table identity_private.invitation_outbox (
  id uuid primary key default gen_random_uuid(),
  invitation_id text not null references identity_private.invitations(id) on delete restrict,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  delivery_envelope jsonb not null check (jsonb_typeof(delivery_envelope)='object'
    and delivery_envelope->>'algorithm'='A256GCM'
    and delivery_envelope->>'version'='1'),
  status text not null default 'queued' check (status in ('queued','processing','sent','failed','cancelled')),
  attempts integer not null default 0 check (attempts>=0),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  unique(invitation_id)
);
create index identity_invitation_outbox_ready_idx on identity_private.invitation_outbox(available_at,created_at) where status in ('queued','failed');

create table identity_private.external_identities (
  id text primary key check (length(id) between 3 and 128),
  account_id text not null references identity_private.accounts(id) on delete restrict,
  provider text not null check (provider in ('google','facebook','microsoft','github','apple')),
  provider_subject text not null check (length(provider_subject) between 1 and 255),
  active boolean not null default true,
  linked_by text not null,
  linked_at timestamptz not null default now(),
  unlinked_by text,
  unlinked_at timestamptz,
  unique(provider,provider_subject),
  check ((active and unlinked_by is null and unlinked_at is null)
      or (not active and unlinked_by is not null and unlinked_at is not null))
);
create index identity_external_account_idx on identity_private.external_identities(account_id,active);

create table identity_private.provider_assertions (
  assertion_id text primary key check (length(assertion_id) between 8 and 200),
  provider text not null,
  provider_subject text not null,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  consumed_by text
);

create table identity_private.account_security_events (
  id uuid primary key default gen_random_uuid(),
  account_id text not null references identity_private.accounts(id) on delete restrict,
  actor_id text not null,
  action text not null check (length(action) between 3 and 120),
  reason text not null check (length(reason) between 1 and 500),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata)='object'),
  before_state jsonb,
  after_state jsonb,
  occurred_at timestamptz not null default now()
);
create index identity_security_events_account_idx on identity_private.account_security_events(account_id,occurred_at desc);

alter table identity_private.accounts enable row level security;
alter table identity_private.invitations enable row level security;
alter table identity_private.invitation_outbox enable row level security;
alter table identity_private.external_identities enable row level security;
alter table identity_private.provider_assertions enable row level security;
alter table identity_private.account_security_events enable row level security;

revoke all on schema identity_private from public, anon, authenticated;
revoke all on all tables in schema identity_private from public, anon, authenticated;
grant usage on schema identity_private to barkalmo_backend;
grant select,insert,update on identity_private.accounts to barkalmo_backend;
grant select,insert,update on identity_private.invitations to barkalmo_backend;
grant select,insert,update on identity_private.invitation_outbox to barkalmo_backend;
grant select,insert,update on identity_private.external_identities to barkalmo_backend;
grant select,insert,update on identity_private.provider_assertions to barkalmo_backend;
grant select,insert on identity_private.account_security_events to barkalmo_backend;

create policy identity_accounts_backend_all on identity_private.accounts for all to barkalmo_backend using (true) with check (true);
create policy identity_invitations_backend_all on identity_private.invitations for all to barkalmo_backend using (true) with check (true);
create policy identity_outbox_backend_all on identity_private.invitation_outbox for all to barkalmo_backend using (true) with check (true);
create policy identity_external_backend_all on identity_private.external_identities for all to barkalmo_backend using (true) with check (true);
create policy identity_assertions_backend_all on identity_private.provider_assertions for all to barkalmo_backend using (true) with check (true);
create policy identity_security_backend_all on identity_private.account_security_events for all to barkalmo_backend using (true) with check (true);
