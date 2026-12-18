-- Formal, versioned loan offers. This records contractual terms and investor decisions only.
-- Acceptance does not create a loan ledger, authorize disbursement, or move money.

create table if not exists investor_platform_private.investor_loan_offers (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references investor_platform_private.investor_loan_applications(id) on delete restrict,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  version integer not null check (version > 0),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  annual_interest_rate_bps integer not null check (annual_interest_rate_bps between 1 and 100000),
  day_count_basis integer not null check (day_count_basis in (360,365)),
  term_days integer not null check (term_days between 1 and 3650),
  fee_minor bigint not null default 0 check (fee_minor >= 0),
  total_interest_minor bigint not null check (total_interest_minor >= 0),
  total_repayable_minor bigint not null check (total_repayable_minor = amount_minor + total_interest_minor + fee_minor),
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  agreement_due_at timestamptz not null,
  installments jsonb not null check (jsonb_typeof(installments)='array' and jsonb_array_length(installments)>0),
  status text not null default 'pending_investor_response'
    check (status in ('pending_investor_response','accepted','declined','withdrawn','expired')),
  created_by_account_id text not null references identity_private.accounts(id) on delete restrict,
  accepted_at timestamptz,
  declined_at timestamptz,
  withdrawn_at timestamptz,
  decision_version integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(application_id,version),
  check (expires_at > issued_at),
  check (agreement_due_at > issued_at),
  check ((status='accepted' and accepted_at is not null and decision_version=version)
      or status<>'accepted'),
  check ((status='declined' and declined_at is not null and decision_version=version)
      or status<>'declined'),
  check ((status='withdrawn' and withdrawn_at is not null) or status<>'withdrawn')
);
create unique index if not exists investor_platform_one_pending_offer_per_application
  on investor_platform_private.investor_loan_offers(application_id)
  where status='pending_investor_response';
create index if not exists investor_platform_loan_offers_account_idx
  on investor_platform_private.investor_loan_offers(account_id,created_at desc);
create index if not exists investor_platform_loan_offers_status_idx
  on investor_platform_private.investor_loan_offers(status,expires_at);

create table if not exists investor_platform_private.investor_loan_offer_events (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references investor_platform_private.investor_loan_offers(id) on delete restrict,
  application_id uuid not null references investor_platform_private.investor_loan_applications(id) on delete restrict,
  account_id text not null references identity_private.accounts(id) on delete restrict,
  actor_account_id text references identity_private.accounts(id) on delete restrict,
  event_type text not null check (event_type in ('created','accepted','declined','withdrawn','expired')),
  offer_version integer not null check (offer_version > 0),
  event_data jsonb not null default '{}'::jsonb check (jsonb_typeof(event_data)='object'),
  created_at timestamptz not null default now()
);
create index if not exists investor_platform_loan_offer_events_offer_idx
  on investor_platform_private.investor_loan_offer_events(offer_id,created_at asc);

alter table investor_platform_private.investor_loan_offers enable row level security;
alter table investor_platform_private.investor_loan_offers force row level security;
alter table investor_platform_private.investor_loan_offer_events enable row level security;
alter table investor_platform_private.investor_loan_offer_events force row level security;
revoke all on investor_platform_private.investor_loan_offers from public,anon,authenticated,service_role;
revoke all on investor_platform_private.investor_loan_offer_events from public,anon,authenticated,service_role;
grant select,insert,update,delete on investor_platform_private.investor_loan_offers to barkalmo_backend;
grant select,insert,update,delete on investor_platform_private.investor_loan_offer_events to barkalmo_backend;
drop policy if exists barkalmo_backend_access on investor_platform_private.investor_loan_offers;
create policy barkalmo_backend_access on investor_platform_private.investor_loan_offers for all to barkalmo_backend using (true) with check (true);
drop policy if exists barkalmo_backend_access on investor_platform_private.investor_loan_offer_events;
create policy barkalmo_backend_access on investor_platform_private.investor_loan_offer_events for all to barkalmo_backend using (true) with check (true);

-- Offer terms are versioned snapshots; prevent in-place alteration of economic terms.
create or replace function investor_platform_private.guard_loan_offer_terms()
returns trigger language plpgsql as $$
begin
  if row(new.application_id,new.account_id,new.version,new.amount_minor,new.currency,
         new.annual_interest_rate_bps,new.day_count_basis,new.term_days,new.fee_minor,
         new.total_interest_minor,new.total_repayable_minor,new.issued_at,new.expires_at,
         new.agreement_due_at,new.installments,new.created_by_account_id)
     is distinct from
     row(old.application_id,old.account_id,old.version,old.amount_minor,old.currency,
         old.annual_interest_rate_bps,old.day_count_basis,old.term_days,old.fee_minor,
         old.total_interest_minor,old.total_repayable_minor,old.issued_at,old.expires_at,
         old.agreement_due_at,old.installments,old.created_by_account_id) then
    raise exception 'LOAN_OFFER_TERMS_IMMUTABLE';
  end if;
  return new;
end $$;
drop trigger if exists investor_loan_offer_terms_immutable on investor_platform_private.investor_loan_offers;
create trigger investor_loan_offer_terms_immutable before update on investor_platform_private.investor_loan_offers
for each row execute function investor_platform_private.guard_loan_offer_terms();

create or replace function investor_platform_private.reject_loan_offer_event_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'LOAN_OFFER_EVENTS_IMMUTABLE';
end $$;
drop trigger if exists investor_loan_offer_events_immutable on investor_platform_private.investor_loan_offer_events;
create trigger investor_loan_offer_events_immutable before update or delete on investor_platform_private.investor_loan_offer_events
for each row execute function investor_platform_private.reject_loan_offer_event_mutation();

revoke all on function investor_platform_private.guard_loan_offer_terms() from public,anon,authenticated,service_role;
revoke all on function investor_platform_private.reject_loan_offer_event_mutation() from public,anon,authenticated,service_role;
grant execute on function investor_platform_private.guard_loan_offer_terms() to barkalmo_backend;
grant execute on function investor_platform_private.reject_loan_offer_event_mutation() to barkalmo_backend;
