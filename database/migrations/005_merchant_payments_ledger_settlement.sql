-- Merchant payments, double-entry journal and settlement foundation.
-- PROPOSAL ONLY: NOT APPLIED. Requires migrations 003 and 004.
begin;
create unique index if not exists connected_payment_accounts_tenant_connection_uq on commerce.connected_payment_accounts(tenant_id,connection_id);
create table if not exists commerce.payment_intents (
 payment_intent_id text primary key, tenant_id text not null, order_id text not null, connection_id text not null,
 provider text not null, provider_payment_reference text, idempotency_key text not null,
 amount_minor bigint not null check(amount_minor>0), currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null default 'created' check(status in ('created','requires-action','processing','succeeded','failed','cancelled','partially-refunded','refunded')),
 expires_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(tenant_id,payment_intent_id), unique(tenant_id,idempotency_key),
 foreign key(tenant_id,order_id) references commerce.orders(tenant_id,order_id),
 foreign key(tenant_id,connection_id) references commerce.connected_payment_accounts(tenant_id,connection_id)
);
create unique index if not exists payment_intents_provider_reference_uq on commerce.payment_intents(provider,provider_payment_reference) where provider_payment_reference is not null;
create index if not exists payment_intents_tenant_created_idx on commerce.payment_intents(tenant_id,created_at desc);
create table if not exists commerce.payment_provider_events (
 provider_event_row_id text primary key, provider text not null, provider_event_id text not null,
 connection_id text, tenant_id text, event_type text not null,
 payload_sha256 char(64) not null check(payload_sha256 ~ '^[0-9a-f]{64}$'),
 signature_verified boolean not null default false, verification_key_version text,
 processing_status text not null default 'received' check(processing_status in ('received','verified','processing','processed','ignored','failed','quarantined')),
 attempt_count integer not null default 0 check(attempt_count>=0), received_at timestamptz not null default now(),
 processed_at timestamptz, last_error_code text, safe_metadata jsonb not null default '{}'::jsonb,
 unique(provider,provider_event_id),
 check((tenant_id is null)=(connection_id is null)),
 foreign key(tenant_id,connection_id) references commerce.connected_payment_accounts(tenant_id,connection_id)
);
create index if not exists payment_provider_events_queue_idx on commerce.payment_provider_events(processing_status,received_at) where processing_status in ('received','verified','failed');
create table if not exists commerce.refund_requests (
 refund_id text primary key, tenant_id text not null, order_id text not null, payment_intent_id text not null,
 requested_by_account_id text not null, amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'), reason_code text not null, reason_note text,
 status text not null default 'requested' check(status in ('requested','under-review','approved','submitted-to-provider','succeeded','failed','rejected','cancelled')),
 provider_refund_reference text, idempotency_key text not null, reviewed_by_account_id text, reviewed_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(tenant_id,refund_id), unique(tenant_id,idempotency_key),
 foreign key(tenant_id,order_id) references commerce.orders(tenant_id,order_id),
 foreign key(tenant_id,payment_intent_id) references commerce.payment_intents(tenant_id,payment_intent_id)
);
create index if not exists refund_requests_tenant_created_idx on commerce.refund_requests(tenant_id,created_at desc);
create table if not exists commerce.settlement_batches (
 settlement_batch_id text primary key, tenant_id text not null references commerce.merchant_tenants(tenant_id),
 connection_id text not null, provider_settlement_reference text not null, currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 gross_minor bigint not null check(gross_minor>=0), fees_minor bigint not null check(fees_minor>=0),
 refunds_minor bigint not null check(refunds_minor>=0), adjustments_minor bigint not null default 0, net_minor bigint not null,
 status text not null default 'reported' check(status in ('reported','matched','exception','paid-out','reversed')),
 expected_arrival_at timestamptz, settled_at timestamptz, created_at timestamptz not null default now(),
 unique(tenant_id,settlement_batch_id), unique(connection_id,provider_settlement_reference),
 foreign key(tenant_id,connection_id) references commerce.connected_payment_accounts(tenant_id,connection_id),
 check(net_minor=gross_minor-fees_minor-refunds_minor+adjustments_minor)
);
create index if not exists settlement_batches_tenant_created_idx on commerce.settlement_batches(tenant_id,created_at desc);
create table if not exists commerce.payout_requests (
 payout_request_id text primary key, tenant_id text not null references commerce.merchant_tenants(tenant_id),
 connection_id text not null, settlement_batch_id text, requested_by_account_id text not null,
 amount_minor bigint not null check(amount_minor>0), currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 destination_reference_token text, idempotency_key text not null,
 status text not null default 'requested' check(status in ('requested','step-up-required','under-review','approved','submitted','paid','failed','rejected','cancelled','reversed')),
 approved_by_account_id text, approved_at timestamptz, provider_payout_reference text, failure_code text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(tenant_id,payout_request_id), unique(tenant_id,idempotency_key),
 foreign key(tenant_id,connection_id) references commerce.connected_payment_accounts(tenant_id,connection_id),
 foreign key(tenant_id,settlement_batch_id) references commerce.settlement_batches(tenant_id,settlement_batch_id)
);
create index if not exists payout_requests_tenant_created_idx on commerce.payout_requests(tenant_id,created_at desc);
create table if not exists commerce.financial_journals (
 journal_id text primary key, tenant_id text not null references commerce.merchant_tenants(tenant_id),
 source_type text not null, source_reference text not null, idempotency_key text not null,
 description text not null, status text not null default 'draft' check(status in ('draft','posted')),
 occurred_at timestamptz not null, created_at timestamptz not null default now(), posted_at timestamptz,
 unique(tenant_id,source_type,source_reference), unique(tenant_id,idempotency_key), unique(tenant_id,journal_id)
);
create index if not exists financial_journals_tenant_time_idx on commerce.financial_journals(tenant_id,occurred_at desc);
create table if not exists commerce.financial_journal_lines (
 journal_line_id text primary key, tenant_id text not null, journal_id text not null,
 account_code text not null, debit_minor bigint not null default 0 check(debit_minor>=0),
 credit_minor bigint not null default 0 check(credit_minor>=0), currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 memo text, created_at timestamptz not null default now(),
 foreign key(tenant_id,journal_id) references commerce.financial_journals(tenant_id,journal_id),
 check((debit_minor>0 and credit_minor=0) or (credit_minor>0 and debit_minor=0))
);
create index if not exists financial_journal_lines_journal_idx on commerce.financial_journal_lines(tenant_id,journal_id);
create or replace function commerce.guard_financial_journal_line() returns trigger language plpgsql as $$
declare v_status text;
begin
 if tg_op in ('UPDATE','DELETE') then
  select status into v_status from commerce.financial_journals where tenant_id=old.tenant_id and journal_id=old.journal_id for update;
  if v_status is distinct from 'draft' then raise exception 'Journal lines may only change while their original journal is draft'; end if;
 end if;
 if tg_op in ('INSERT','UPDATE') then
  select status into v_status from commerce.financial_journals where tenant_id=new.tenant_id and journal_id=new.journal_id for update;
  if v_status is distinct from 'draft' then raise exception 'Journal lines may only change while their target journal is draft'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end; $$;
drop trigger if exists financial_journal_lines_guard on commerce.financial_journal_lines;
create trigger financial_journal_lines_guard before insert or update or delete on commerce.financial_journal_lines for each row execute function commerce.guard_financial_journal_line();
create or replace function commerce.guard_financial_journal_header() returns trigger language plpgsql as $$
begin
 if tg_op='INSERT' then
  if new.status<>'draft' or new.posted_at is not null then raise exception 'New journals must start as unposted drafts'; end if;
  return new;
 end if;
 if tg_op='DELETE' then raise exception 'Journal headers are retained; posted and draft journals cannot be deleted'; end if;
 if old.status='posted' then raise exception 'Posted journals are immutable'; end if;
 if new.status not in ('draft','posted') then raise exception 'Invalid journal state'; end if;
 if new.status='posted' and (old.status<>'draft' or new.posted_at is null) then raise exception 'Invalid journal posting transition'; end if;
 return new;
end; $$;
drop trigger if exists financial_journals_header_guard on commerce.financial_journals;
create trigger financial_journals_header_guard before insert or update or delete on commerce.financial_journals for each row execute function commerce.guard_financial_journal_header();
create or replace function commerce.post_financial_journal(p_tenant_id text,p_journal_id text) returns void
language plpgsql security definer set search_path=pg_catalog,commerce as $$
declare v_status text; v_count integer; v_debits numeric; v_credits numeric; v_currencies integer;
begin
 select status into v_status from commerce.financial_journals where tenant_id=p_tenant_id and journal_id=p_journal_id for update;
 if not found then raise exception 'Journal not found'; end if;
 if v_status<>'draft' then raise exception 'Only draft journals can be posted'; end if;
 select count(*),coalesce(sum(debit_minor),0),coalesce(sum(credit_minor),0),count(distinct currency)
 into v_count,v_debits,v_credits,v_currencies from commerce.financial_journal_lines where tenant_id=p_tenant_id and journal_id=p_journal_id;
 if v_count<2 then raise exception 'A journal needs at least two lines'; end if;
 if v_currencies<>1 then raise exception 'Journal lines must use one currency'; end if;
 if v_debits<=0 or v_debits<>v_credits then raise exception 'Journal debits and credits must balance'; end if;
 update commerce.financial_journals set status='posted',posted_at=now() where tenant_id=p_tenant_id and journal_id=p_journal_id;
end; $$;
create table if not exists commerce.reconciliation_runs (
 reconciliation_run_id text primary key, tenant_id text not null, connection_id text not null,
 provider_report_reference text not null, period_start timestamptz not null, period_end timestamptz not null,
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'), provider_total_minor bigint not null,
 ledger_total_minor bigint not null, difference_minor bigint not null,
 status text not null default 'running' check(status in ('running','matched','exceptions','failed')),
 started_at timestamptz not null default now(), completed_at timestamptz, summary jsonb not null default '{}'::jsonb,
 unique(tenant_id,reconciliation_run_id), unique(connection_id,provider_report_reference),
 foreign key(tenant_id,connection_id) references commerce.connected_payment_accounts(tenant_id,connection_id),
 check(period_end>period_start), check(difference_minor=provider_total_minor-ledger_total_minor)
);
create index if not exists reconciliation_runs_tenant_period_idx on commerce.reconciliation_runs(tenant_id,period_end desc);
create table if not exists commerce.reconciliation_exceptions (
 exception_id text primary key, tenant_id text not null, reconciliation_run_id text not null,
 source_reference text, exception_type text not null check(exception_type in ('missing-provider-event','missing-ledger-entry','amount-mismatch','currency-mismatch','duplicate-reference','timing-difference','unknown')),
 status text not null default 'open' check(status in ('open','investigating','resolved','waived')),
 expected_minor bigint, actual_minor bigint, currency char(3), resolution_note text,
 resolved_by_account_id text, resolved_at timestamptz, created_at timestamptz not null default now(),
 foreign key(tenant_id,reconciliation_run_id) references commerce.reconciliation_runs(tenant_id,reconciliation_run_id)
);
create index if not exists reconciliation_exceptions_open_idx on commerce.reconciliation_exceptions(tenant_id,status,created_at desc);
alter table commerce.payment_intents enable row level security;
alter table commerce.payment_provider_events enable row level security;
alter table commerce.refund_requests enable row level security;
alter table commerce.settlement_batches enable row level security;
alter table commerce.payout_requests enable row level security;
alter table commerce.financial_journals enable row level security;
alter table commerce.financial_journal_lines enable row level security;
alter table commerce.reconciliation_runs enable row level security;
alter table commerce.reconciliation_exceptions enable row level security;
revoke all on commerce.payment_intents,commerce.payment_provider_events,commerce.refund_requests,commerce.settlement_batches,commerce.payout_requests,commerce.financial_journals,commerce.financial_journal_lines,commerce.reconciliation_runs,commerce.reconciliation_exceptions from public,anon,authenticated;
grant select,insert,update,delete on commerce.payment_intents,commerce.payment_provider_events,commerce.refund_requests,commerce.settlement_batches,commerce.payout_requests,commerce.financial_journals,commerce.financial_journal_lines,commerce.reconciliation_runs,commerce.reconciliation_exceptions to service_role;
revoke all on function commerce.post_financial_journal(text,text) from public,anon,authenticated;
grant execute on function commerce.post_financial_journal(text,text) to service_role;
comment on schema commerce is 'Backend-only merchant commerce, payment and financial records; all operations require trusted server APIs.';
commit;
