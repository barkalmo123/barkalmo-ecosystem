-- Persistent, versioned investor loan agreements and append-only signature history.
-- This stores contractual records only. It does not create loans or move funds.

create table if not exists investor_platform_private.investor_loan_agreements (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references investor_platform_private.investor_loan_offers(id) on delete restrict,
  application_id uuid not null references investor_platform_private.investor_loan_applications(id) on delete restrict,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  offer_version integer not null check (offer_version > 0),
  agreement_version integer not null check (agreement_version > 0),
  created_by_account_id text not null references identity_private.accounts(id) on delete restrict,
  agreement_document jsonb not null check (jsonb_typeof(agreement_document)='object'),
  agreement_text text not null check (length(agreement_text) between 100 and 50000),
  disclosures jsonb not null check (jsonb_typeof(disclosures)='array' and jsonb_array_length(disclosures)>0),
  document_sha256 char(64) not null check (document_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending_investor_signature'
    check (status in ('pending_investor_signature','investor_signed','executed','expired')),
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  investor_signed_at timestamptz,
  investor_typed_full_name text,
  investor_consent boolean not null default false,
  investor_acknowledgements jsonb not null default '[]'::jsonb
    check (jsonb_typeof(investor_acknowledgements)='array'),
  countersigned_at timestamptz,
  countersigned_by_account_id text references identity_private.accounts(id) on delete restrict,
  executed_at timestamptz,
  expired_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(offer_id,agreement_version),
  check (expires_at > issued_at),
  check ((status in ('investor_signed','executed') and investor_signed_at is not null
          and investor_consent and length(coalesce(investor_typed_full_name,'')) between 3 and 160)
      or status not in ('investor_signed','executed')),
  check ((status='executed' and countersigned_at is not null
          and countersigned_by_account_id is not null
          and countersigned_by_account_id <> created_by_account_id
          and executed_at is not null)
      or status<>'executed'),
  check ((status='expired' and expired_at is not null) or status<>'expired')
);
create index if not exists investor_platform_agreements_account_idx
  on investor_platform_private.investor_loan_agreements(account_id,created_at desc);
create index if not exists investor_platform_agreements_status_idx
  on investor_platform_private.investor_loan_agreements(status,expires_at);

create table if not exists investor_platform_private.investor_loan_agreement_events (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid not null references investor_platform_private.investor_loan_agreements(id) on delete restrict,
  offer_id uuid not null references investor_platform_private.investor_loan_offers(id) on delete restrict,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  actor_account_id text not null references identity_private.accounts(id) on delete restrict,
  event_type text not null check (event_type in ('issued','investor_signed','admin_countersigned','expired')),
  document_sha256 char(64) not null check (document_sha256 ~ '^[0-9a-f]{64}$'),
  event_data jsonb not null default '{}'::jsonb check (jsonb_typeof(event_data)='object'),
  created_at timestamptz not null default now()
);
create index if not exists investor_platform_agreement_events_history_idx
  on investor_platform_private.investor_loan_agreement_events(agreement_id,created_at asc);

alter table investor_platform_private.investor_loan_agreements enable row level security;
alter table investor_platform_private.investor_loan_agreements force row level security;
alter table investor_platform_private.investor_loan_agreement_events enable row level security;
alter table investor_platform_private.investor_loan_agreement_events force row level security;
revoke all on investor_platform_private.investor_loan_agreements from public,anon,authenticated,service_role;
revoke all on investor_platform_private.investor_loan_agreement_events from public,anon,authenticated,service_role;
grant select,insert,update on investor_platform_private.investor_loan_agreements to barkalmo_backend;
grant select,insert on investor_platform_private.investor_loan_agreement_events to barkalmo_backend;
drop policy if exists barkalmo_backend_access on investor_platform_private.investor_loan_agreements;
create policy barkalmo_backend_access on investor_platform_private.investor_loan_agreements
  for all to barkalmo_backend using (true) with check (true);
drop policy if exists barkalmo_backend_access on investor_platform_private.investor_loan_agreement_events;
create policy barkalmo_backend_access on investor_platform_private.investor_loan_agreement_events
  for all to barkalmo_backend using (true) with check (true);

-- Freeze the accepted offer snapshot, agreement wording, disclosures and hash after issue.
create or replace function investor_platform_private.guard_investor_loan_agreement_document()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if old.status in ('executed','expired') then
    raise exception 'INVESTOR_LOAN_AGREEMENT_TERMINAL';
  end if;
  if row(new.offer_id,new.application_id,new.account_id,new.offer_version,new.agreement_version,
         new.created_by_account_id,new.agreement_document,new.agreement_text,new.disclosures,
         new.document_sha256,new.issued_at,new.expires_at)
     is distinct from
     row(old.offer_id,old.application_id,old.account_id,old.offer_version,old.agreement_version,
         old.created_by_account_id,old.agreement_document,old.agreement_text,old.disclosures,
         old.document_sha256,old.issued_at,old.expires_at) then
    raise exception 'INVESTOR_LOAN_AGREEMENT_DOCUMENT_IMMUTABLE';
  end if;
  if old.status='pending_investor_signature'
     and new.status not in ('pending_investor_signature','investor_signed','expired') then
    raise exception 'INVESTOR_LOAN_AGREEMENT_INVALID_TRANSITION';
  end if;
  if old.status='investor_signed'
     and new.status not in ('investor_signed','executed','expired') then
    raise exception 'INVESTOR_LOAN_AGREEMENT_INVALID_TRANSITION';
  end if;
  if old.status in ('investor_signed','executed')
     and row(new.investor_signed_at,new.investor_typed_full_name,new.investor_consent,new.investor_acknowledgements)
       is distinct from
         row(old.investor_signed_at,old.investor_typed_full_name,old.investor_consent,old.investor_acknowledgements) then
    raise exception 'INVESTOR_LOAN_AGREEMENT_SIGNATURE_IMMUTABLE';
  end if;
  return new;
end $;
drop trigger if exists investor_loan_agreement_document_immutable
  on investor_platform_private.investor_loan_agreements;
create trigger investor_loan_agreement_document_immutable
  before update on investor_platform_private.investor_loan_agreements
  for each row execute function investor_platform_private.guard_investor_loan_agreement_document();

create or replace function investor_platform_private.reject_investor_loan_agreement_event_mutation()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'INVESTOR_LOAN_AGREEMENT_EVENTS_IMMUTABLE';
end $$;
drop trigger if exists investor_loan_agreement_events_immutable
  on investor_platform_private.investor_loan_agreement_events;
create trigger investor_loan_agreement_events_immutable
  before update or delete on investor_platform_private.investor_loan_agreement_events
  for each row execute function investor_platform_private.reject_investor_loan_agreement_event_mutation();

revoke all on function investor_platform_private.guard_investor_loan_agreement_document() from public,anon,authenticated,service_role;
revoke all on function investor_platform_private.reject_investor_loan_agreement_event_mutation() from public,anon,authenticated,service_role;
grant execute on function investor_platform_private.guard_investor_loan_agreement_document() to barkalmo_backend;
grant execute on function investor_platform_private.reject_investor_loan_agreement_event_mutation() to barkalmo_backend;
