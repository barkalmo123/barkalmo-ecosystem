-- PROPOSAL ONLY: review with the finance owner and database owner before execution.
-- Separates approved employee expense claims from payment evidence and bank reconciliation.
-- This migration does not initiate a transfer and does not treat a manual reference as proof of payment.
BEGIN;

CREATE TABLE finance.expense_claim_settlements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company'
   CHECK (legal_entity_code='barkalmo_company'),
 approval_request_id uuid NOT NULL
   REFERENCES finance.approval_requests(id) ON DELETE RESTRICT,
 claim_reference text NOT NULL,
 department_id text,
 amount_minor bigint NOT NULL CHECK (amount_minor > 0),
 currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
 status text NOT NULL DEFAULT 'awaiting_payment'
   CHECK (status IN ('awaiting_payment','awaiting_verification','verified_settled','rejected')),
 provider text,
 provider_reference text,
 provider_event_id text,
 payment_occurred_at timestamptz,
 submitted_by text NOT NULL,
 submitted_at timestamptz NOT NULL DEFAULT now(),
 verified_by text,
 verified_at timestamptz,
 verification_reason text,
 version integer NOT NULL DEFAULT 1 CHECK (version > 0),
 idempotency_key text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (legal_entity_code, approval_request_id),
 UNIQUE (legal_entity_code, idempotency_key),
 CHECK (
   (status <> 'verified_settled')
   OR (provider IS NOT NULL AND provider_reference IS NOT NULL
       AND provider_event_id IS NOT NULL AND payment_occurred_at IS NOT NULL
       AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
 )
);
CREATE UNIQUE INDEX finance_expense_settlement_provider_reference_uq
 ON finance.expense_claim_settlements(legal_entity_code,provider,provider_reference)
 WHERE provider IS NOT NULL AND provider_reference IS NOT NULL;
CREATE UNIQUE INDEX finance_expense_settlement_provider_event_uq
 ON finance.expense_claim_settlements(legal_entity_code,provider,provider_event_id)
 WHERE provider IS NOT NULL AND provider_event_id IS NOT NULL;
CREATE INDEX finance_expense_settlement_queue_idx
 ON finance.expense_claim_settlements(status,department_id,submitted_at DESC);

CREATE TABLE finance.expense_claim_settlement_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 settlement_id uuid NOT NULL
   REFERENCES finance.expense_claim_settlements(id) ON DELETE RESTRICT,
 event_type text NOT NULL
   CHECK (event_type IN ('settlement_prepared','settlement_submitted','provider_verified','provider_rejected')),
 actor_id text NOT NULL,
 provider_event_id text,
 reason text NOT NULL,
 metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX finance_expense_settlement_events_idx
 ON finance.expense_claim_settlement_events(settlement_id,occurred_at,id);

CREATE OR REPLACE FUNCTION finance.guard_expense_claim_settlement()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'Expense settlement records are retained; use a corrective event'
    USING ERRCODE='55000';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.approval_request_id IS DISTINCT FROM OLD.approval_request_id
     OR NEW.claim_reference IS DISTINCT FROM OLD.claim_reference
     OR NEW.department_id IS DISTINCT FROM OLD.department_id
     OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
     OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key THEN
   RAISE EXCEPTION 'Approved claim identity and amount are immutable'
     USING ERRCODE='55000';
  END IF;
  IF NEW.version <> OLD.version + 1 THEN
   RAISE EXCEPTION 'Settlement version must increment by one'
     USING ERRCODE='23514';
  END IF;
  IF OLD.status='verified_settled' THEN
   RAISE EXCEPTION 'Verified settlement is immutable; use a reversal workflow'
     USING ERRCODE='55000';
  END IF;
  IF NEW.status='verified_settled'
     AND (NEW.provider_event_id IS NULL OR NEW.verified_by IS NULL
          OR NEW.verified_at IS NULL OR NEW.payment_occurred_at IS NULL) THEN
   RAISE EXCEPTION 'Only provider-verified payment evidence may settle a claim'
     USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER finance_expense_claim_settlement_guard
 BEFORE UPDATE OR DELETE ON finance.expense_claim_settlements
 FOR EACH ROW EXECUTE FUNCTION finance.guard_expense_claim_settlement();

CREATE OR REPLACE FUNCTION finance.reject_expense_settlement_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Expense settlement events are append-only'
   USING ERRCODE='55000';
END $$;
CREATE TRIGGER finance_expense_settlement_events_immutable
 BEFORE UPDATE OR DELETE ON finance.expense_claim_settlement_events
 FOR EACH ROW EXECUTE FUNCTION finance.reject_expense_settlement_event_mutation();

REVOKE ALL ON finance.expense_claim_settlements FROM PUBLIC;
REVOKE ALL ON finance.expense_claim_settlement_events FROM PUBLIC;
REVOKE ALL ON FUNCTION finance.guard_expense_claim_settlement() FROM PUBLIC;
REVOKE ALL ON FUNCTION finance.reject_expense_settlement_event_mutation() FROM PUBLIC;
COMMIT;

-- Runtime roles and provider callback verification grants are intentionally not granted here.
-- The provider adapter must verify callback authenticity and exact approval amount/currency
-- before setting status='verified_settled'. Finance users may only submit pending evidence.
-- This proposal is not applied.
