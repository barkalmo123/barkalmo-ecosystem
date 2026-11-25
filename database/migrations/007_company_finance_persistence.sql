-- PROPOSAL ONLY: review with the accountant and database owner before execution.
-- Company books only. Merchant balances, orders, payouts and customer funds are not stored here.
BEGIN;
CREATE SCHEMA IF NOT EXISTS finance;

CREATE TABLE finance.chart_accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK (legal_entity_code='barkalmo_company'),
 account_code text NOT NULL, account_name text NOT NULL,
 account_type text NOT NULL CHECK (account_type IN ('asset','liability','equity','income','expense')),
 currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
 parent_account_id uuid REFERENCES finance.chart_accounts(id),
 allow_posting boolean NOT NULL DEFAULT true,
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','archived')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(legal_entity_code,account_code), CHECK(parent_account_id IS NULL OR parent_account_id<>id)
);

CREATE TABLE finance.journals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK (legal_entity_code='barkalmo_company'),
 source_scope text NOT NULL CHECK (source_scope IN ('barkalmo_company','barkalmo_subscription','academy','hybrid_cyber','professional_services','ordering','other_company_income')),
 source_reference text NOT NULL, description text NOT NULL,
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), occurred_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','posted')),
 debit_total_minor bigint, credit_total_minor bigint, created_by text NOT NULL,
 posted_by text, posted_at timestamptz, reversal_of uuid REFERENCES finance.journals(id),
 idempotency_key text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(legal_entity_code,idempotency_key),
 CHECK((status='draft' AND posted_at IS NULL AND posted_by IS NULL) OR (status='posted' AND posted_at IS NOT NULL AND posted_by IS NOT NULL)),
 CHECK(reversal_of IS NULL OR reversal_of<>id)
);
CREATE UNIQUE INDEX finance_one_reversal_per_journal ON finance.journals(reversal_of) WHERE reversal_of IS NOT NULL;
CREATE INDEX finance_journals_period_idx ON finance.journals(occurred_at,currency) WHERE status='posted';

CREATE TABLE finance.journal_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), journal_id uuid NOT NULL REFERENCES finance.journals(id) ON DELETE RESTRICT,
 line_number integer NOT NULL CHECK(line_number>0), account_id uuid NOT NULL REFERENCES finance.chart_accounts(id) ON DELETE RESTRICT,
 debit_minor bigint NOT NULL DEFAULT 0 CHECK(debit_minor>=0), credit_minor bigint NOT NULL DEFAULT 0 CHECK(credit_minor>=0),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), memo text,
 UNIQUE(journal_id,line_number),
 CHECK((debit_minor>0 AND credit_minor=0) OR (credit_minor>0 AND debit_minor=0))
);
CREATE INDEX finance_journal_lines_account_idx ON finance.journal_lines(account_id,journal_id);

CREATE TABLE finance.company_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK(legal_entity_code='barkalmo_company'),
 entry_type text NOT NULL CHECK(entry_type IN ('income','expense','supplier_invoice','expense_claim','purchase_request','budget_allocation')),
 source_scope text NOT NULL CHECK(source_scope IN ('barkalmo_subscription','academy','hybrid_cyber','professional_services','ordering','other_company_income')),
 source_reference text NOT NULL, department_id text, amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), occurred_at timestamptz NOT NULL,
 description text NOT NULL, status text NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','approved','rejected','paid','void')),
 created_by text NOT NULL, idempotency_key text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(legal_entity_code,idempotency_key)
);
CREATE INDEX finance_company_entries_period_idx ON finance.company_entries(occurred_at,department_id,currency);

CREATE TABLE finance.budgets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK(legal_entity_code='barkalmo_company'),
 department_id text NOT NULL, period_start date NOT NULL, amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','rejected','closed')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0), created_by text NOT NULL, decided_by text, reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(legal_entity_code,department_id,period_start,currency),
 CHECK(extract(day FROM period_start)=1)
);

CREATE TABLE finance.suppliers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK(legal_entity_code='barkalmo_company'),
 supplier_name text NOT NULL, registration_reference_ciphertext bytea, tax_reference_ciphertext bytea,
 contact_reference_ciphertext bytea,
 verification_status text NOT NULL DEFAULT 'pending_verification'
 CHECK(verification_status IN ('pending_verification','verified','rejected','suspended')),
 created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE finance.approval_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK(legal_entity_code='barkalmo_company'),
 request_kind text NOT NULL CHECK(request_kind IN ('purchase_request','supplier_invoice','expense_claim')),
 reference_id text NOT NULL, department_id text, amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 status text NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','approved','rejected','returned')),
 requested_by text NOT NULL, decided_by text, decision_reason text,
 version integer NOT NULL DEFAULT 1 CHECK(version>0), idempotency_key text NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz,
 UNIQUE(legal_entity_code,idempotency_key),
 CHECK(decided_by IS NULL OR decided_by<>requested_by)
);
CREATE INDEX finance_approval_queue_idx ON finance.approval_requests(status,department_id,requested_at);

CREATE TABLE finance.settlement_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK(legal_entity_code='barkalmo_company'),
 provider text NOT NULL, provider_reference text NOT NULL, settlement_reference text NOT NULL,
 source_scope text NOT NULL CHECK(source_scope IN ('barkalmo_subscription','academy','hybrid_cyber','professional_services','ordering','other_company_income')),
 amount_minor bigint NOT NULL CHECK(amount_minor>=0), currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 settled_at timestamptz NOT NULL, recorded_by text NOT NULL, idempotency_key text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(legal_entity_code,provider,provider_reference), UNIQUE(legal_entity_code,idempotency_key)
);

CREATE TABLE finance.bank_statement_imports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK(legal_entity_code='barkalmo_company'),
 bank_account_ref_ciphertext bytea NOT NULL, source_file_digest char(64) NOT NULL,
 statement_period_start date NOT NULL, statement_period_end date NOT NULL,
 imported_by text NOT NULL, imported_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(legal_entity_code,source_file_digest), CHECK(statement_period_end>=statement_period_start)
);
CREATE TABLE finance.bank_statement_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 import_id uuid NOT NULL REFERENCES finance.bank_statement_imports(id) ON DELETE RESTRICT,
 external_line_reference text NOT NULL, transaction_at timestamptz NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0), direction text NOT NULL CHECK(direction IN ('credit','debit')),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), provider_reference text, description text,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(import_id,external_line_reference)
);
CREATE INDEX finance_bank_statement_unmatched_idx ON finance.bank_statement_lines(transaction_at,currency);

CREATE TABLE finance.reconciliation_matches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK(legal_entity_code='barkalmo_company'),
 settlement_evidence_id uuid NOT NULL UNIQUE REFERENCES finance.settlement_evidence(id) ON DELETE RESTRICT,
 bank_statement_line_id uuid NOT NULL UNIQUE REFERENCES finance.bank_statement_lines(id) ON DELETE RESTRICT,
 matched_by text NOT NULL, matched_at timestamptz NOT NULL DEFAULT now(), reason text NOT NULL,
 idempotency_key text NOT NULL, UNIQUE(legal_entity_code,idempotency_key)
);

CREATE TABLE finance.audit_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK(legal_entity_code='barkalmo_company'),
 actor_id text NOT NULL, event_type text NOT NULL, target_type text NOT NULL, target_id text NOT NULL,
 reason text NOT NULL, correlation_id text, occurred_at timestamptz NOT NULL DEFAULT now(),
 metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX finance_audit_target_idx ON finance.audit_events(target_type,target_id,occurred_at);

CREATE TABLE finance.outbox_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK(legal_entity_code='barkalmo_company'),
 event_type text NOT NULL, aggregate_type text NOT NULL, aggregate_id text NOT NULL,
 aggregate_version integer NOT NULL CHECK(aggregate_version>0), idempotency_key text NOT NULL UNIQUE,
 payload jsonb NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','leased','delivered','failed')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0), available_at timestamptz NOT NULL DEFAULT now(),
 lease_until timestamptz, last_error_code text, created_at timestamptz NOT NULL DEFAULT now(), delivered_at timestamptz
);
CREATE INDEX finance_outbox_due_idx ON finance.outbox_events(available_at,created_at)
 WHERE status IN ('pending','failed','leased');

CREATE OR REPLACE FUNCTION finance.assert_journal_balanced(p_journal_id uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_status text; v_currency char(3); v_count bigint; v_debits numeric; v_credits numeric; v_bad bigint;
BEGIN
 SELECT status,currency INTO v_status,v_currency FROM finance.journals WHERE id=p_journal_id;
 IF NOT FOUND OR v_status<>'posted' THEN RETURN; END IF;
 SELECT count(*),coalesce(sum(debit_minor::numeric),0),coalesce(sum(credit_minor::numeric),0)
 INTO v_count,v_debits,v_credits FROM finance.journal_lines WHERE journal_id=p_journal_id AND currency=v_currency;
 SELECT count(*) INTO v_bad FROM finance.journal_lines l
 JOIN finance.chart_accounts a ON a.id=l.account_id
 WHERE l.journal_id=p_journal_id AND (l.currency<>v_currency OR a.currency<>v_currency OR a.status<>'active' OR a.allow_posting IS NOT TRUE);
 IF v_count<2 OR v_debits<=0 OR v_debits<>v_credits OR v_bad<>0 THEN
  RAISE EXCEPTION 'Journal % is not balanced or contains non-postable accounts',p_journal_id USING ERRCODE='23514';
 END IF;
 UPDATE finance.journals SET debit_total_minor=v_debits::bigint,credit_total_minor=v_credits::bigint WHERE id=p_journal_id;
END $$;

CREATE OR REPLACE FUNCTION finance.check_journal_integrity_trigger()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='journals' THEN PERFORM finance.assert_journal_balanced(COALESCE(NEW.id,OLD.id));
 ELSE PERFORM finance.assert_journal_balanced(COALESCE(NEW.journal_id,OLD.journal_id)); END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER finance_journal_header_balanced AFTER INSERT OR UPDATE ON finance.journals
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance.check_journal_integrity_trigger();
CREATE CONSTRAINT TRIGGER finance_journal_lines_balanced AFTER INSERT OR UPDATE OR DELETE ON finance.journal_lines
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance.check_journal_integrity_trigger();

CREATE OR REPLACE FUNCTION finance.guard_posted_journal_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_id uuid; v_status text;
BEGIN
 IF TG_TABLE_NAME='journals' THEN v_id:=COALESCE(OLD.id,NEW.id); ELSE v_id:=COALESCE(OLD.journal_id,NEW.journal_id); END IF;
 SELECT status INTO v_status FROM finance.journals WHERE id=v_id;
 IF v_status='posted' THEN RAISE EXCEPTION 'Posted journals are immutable; post a reversal instead' USING ERRCODE='55000'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER finance_journal_header_immutable BEFORE UPDATE OR DELETE ON finance.journals
 FOR EACH ROW EXECUTE FUNCTION finance.guard_posted_journal_mutation();
CREATE TRIGGER finance_journal_lines_immutable BEFORE INSERT OR UPDATE OR DELETE ON finance.journal_lines
 FOR EACH ROW EXECUTE FUNCTION finance.guard_posted_journal_mutation();

CREATE OR REPLACE FUNCTION finance.guard_approval_decision()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Approval version must increment by one' USING ERRCODE='23514'; END IF;
 IF NEW.status<>'submitted' AND NEW.decided_by IS DISTINCT FROM OLD.decided_by THEN
  IF NEW.decided_by=NEW.requested_by THEN RAISE EXCEPTION 'Requester cannot decide own approval' USING ERRCODE='23514'; END IF;
  IF NEW.decided_at IS NULL THEN RAISE EXCEPTION 'Decision timestamp required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER finance_approval_decision_guard BEFORE UPDATE ON finance.approval_requests
 FOR EACH ROW EXECUTE FUNCTION finance.guard_approval_decision();

CREATE OR REPLACE FUNCTION finance.reject_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Finance audit events are append-only' USING ERRCODE='55000'; END $$;
CREATE TRIGGER finance_audit_immutable BEFORE UPDATE OR DELETE ON finance.audit_events
 FOR EACH ROW EXECUTE FUNCTION finance.reject_audit_mutation();

REVOKE ALL ON ALL TABLES IN SCHEMA finance FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA finance FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA finance FROM PUBLIC;
COMMIT;

-- Required single-connection transaction: insert draft journal; insert lines; mark posted;
-- insert audit and outbox rows; commit. Deferred balance triggers validate at commit.
-- DB roles, RLS/tenant policies, encryption keys, backups and migration runner require review.
-- This migration is not applied.