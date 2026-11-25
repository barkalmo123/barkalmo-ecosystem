-- PROPOSAL ONLY: requires accountant, database owner and migration review before execution.
-- Periods are explicitly configured; no fiscal-year or month-end convention is assumed.
BEGIN;
CREATE TABLE finance.accounting_periods (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK(legal_entity_code='barkalmo_company'),
 period_start date NOT NULL,
 period_end date NOT NULL,
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 created_by text NOT NULL,
 reason text NOT NULL,
 closed_by text,
 closed_at timestamptz,
 close_reason text,
 reopened_by text,
 reopened_at timestamptz,
 reopen_reason text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(period_end>=period_start),
 CHECK((status='open' AND closed_at IS NULL) OR status='closed')
);
CREATE INDEX finance_accounting_period_lookup_idx
 ON finance.accounting_periods(legal_entity_code,period_start,period_end);

CREATE OR REPLACE FUNCTION finance.guard_accounting_period_overlap()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 -- Serialize concurrent period creation/update attempts before checking for overlap.
 PERFORM pg_advisory_xact_lock(hashtext(NEW.legal_entity_code));
 IF EXISTS (
  SELECT 1 FROM finance.accounting_periods p
  WHERE p.legal_entity_code=NEW.legal_entity_code
   AND p.id IS DISTINCT FROM NEW.id
   AND daterange(p.period_start,p.period_end,'[]') && daterange(NEW.period_start,NEW.period_end,'[]')
 ) THEN
  RAISE EXCEPTION 'Accounting periods may not overlap' USING ERRCODE='23P01';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER finance_accounting_period_no_overlap
 BEFORE INSERT OR UPDATE OF period_start,period_end ON finance.accounting_periods
 FOR EACH ROW EXECUTE FUNCTION finance.guard_accounting_period_overlap();

-- Database backstop: a journal cannot transition to posted unless its date belongs to an open period.
-- FOR SHARE serializes posting against a concurrent period close (which takes FOR UPDATE).
CREATE OR REPLACE FUNCTION finance.guard_journal_accounting_period()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_period finance.accounting_periods%ROWTYPE;
BEGIN
 IF NEW.status='posted' AND OLD.status IS DISTINCT FROM 'posted' THEN
  SELECT * INTO v_period
  FROM finance.accounting_periods
  WHERE legal_entity_code=NEW.legal_entity_code
    AND period_start<=NEW.occurred_at::date
    AND period_end>=NEW.occurred_at::date
  FOR SHARE;
  IF NOT FOUND OR v_period.status<>'open' THEN
   RAISE EXCEPTION 'No open accounting period for journal date' USING ERRCODE='55000';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER finance_journal_open_period_required
 BEFORE UPDATE OF status ON finance.journals
 FOR EACH ROW EXECUTE FUNCTION finance.guard_journal_accounting_period();

REVOKE ALL ON finance.accounting_periods FROM PUBLIC;
REVOKE ALL ON FUNCTION finance.guard_accounting_period_overlap() FROM PUBLIC;
REVOKE ALL ON FUNCTION finance.guard_journal_accounting_period() FROM PUBLIC;
COMMIT;

-- Period close is a controlled application transaction:
-- lock period FOR UPDATE; verify no draft journals, submitted approvals or unmatched
-- company settlement evidence; update status/version; append audit and outbox atomically.
-- Reopening requires privileged authorization, a reason, version check, audit and outbox.
-- Migration 008 is not applied.
