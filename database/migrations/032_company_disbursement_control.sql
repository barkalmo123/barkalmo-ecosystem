-- PROPOSAL ONLY. Review and approve before applying to the company finance database.
-- All employee/company disbursements pass through a Super Admin authorization gate.
BEGIN;
CREATE TABLE finance.company_disbursements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 legal_entity_code text NOT NULL DEFAULT 'barkalmo_company' CHECK(legal_entity_code='barkalmo_company'),
 source_type text NOT NULL CHECK(source_type IN ('payroll','employee_reimbursement','employee_allowance','employee_expense','department_operational','supplier_payment')),
 source_id text NOT NULL,
 department_id text NOT NULL,
 employee_id text,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 beneficiary_token_ciphertext text NOT NULL,
 status text NOT NULL DEFAULT 'pending_superadmin' CHECK(status IN ('pending_superadmin','approved_waiting_provider','provider_pending','provider_failed','verified_paid','rejected')),
 provider text,
 provider_reference text,
 requested_by text NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT now(),
 approved_by text,
 approved_at timestamptz,
 decision_reason text,
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 idempotency_key text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(legal_entity_code,source_type,source_id),
 UNIQUE(legal_entity_code,idempotency_key),
 CHECK(status NOT IN ('approved_waiting_provider','provider_pending','provider_failed','verified_paid','rejected') OR (approved_by IS NOT NULL AND approved_at IS NOT NULL AND decision_reason IS NOT NULL)),
 CHECK(status NOT IN ('provider_pending','provider_failed','verified_paid') OR provider IS NOT NULL),
 CHECK(status<>'verified_paid' OR (provider_reference IS NOT NULL))
);
CREATE INDEX finance_company_disbursement_queue_idx ON finance.company_disbursements(status,department_id,requested_at DESC);
CREATE UNIQUE INDEX finance_company_disbursement_provider_ref_uq ON finance.company_disbursements(legal_entity_code,provider,provider_reference) WHERE provider_reference IS NOT NULL;
CREATE TABLE finance.company_disbursement_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 disbursement_id uuid NOT NULL REFERENCES finance.company_disbursements(id) ON DELETE RESTRICT,
 event_type text NOT NULL CHECK(event_type IN ('requested','superadmin_approved','superadmin_rejected','provider_initiated','provider_failed','provider_verified_paid')),
 actor_id text NOT NULL,
 reason text NOT NULL,
 metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX finance_company_disbursement_events_idx ON finance.company_disbursement_events(disbursement_id,occurred_at,id);
CREATE OR REPLACE FUNCTION finance.guard_company_disbursement()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disbursements are retained; use a corrective event' USING ERRCODE='55000'; END IF;
 IF NEW.source_type IS DISTINCT FROM OLD.source_type OR NEW.source_id IS DISTINCT FROM OLD.source_id OR NEW.department_id IS DISTINCT FROM OLD.department_id OR NEW.employee_id IS DISTINCT FROM OLD.employee_id OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor OR NEW.currency IS DISTINCT FROM OLD.currency OR NEW.beneficiary_token_ciphertext IS DISTINCT FROM OLD.beneficiary_token_ciphertext OR NEW.requested_by IS DISTINCT FROM OLD.requested_by OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key THEN RAISE EXCEPTION 'Disbursement source and beneficiary details are immutable' USING ERRCODE='55000'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Disbursement version must increment by one' USING ERRCODE='23514'; END IF;
 IF OLD.status='verified_paid' THEN RAISE EXCEPTION 'Verified disbursements are immutable; use a reversal workflow' USING ERRCODE='55000'; END IF;
 IF NEW.status='verified_paid' AND (NEW.provider_reference IS NULL OR NEW.provider IS NULL) THEN RAISE EXCEPTION 'Only verified provider evidence may mark a disbursement paid' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER finance_company_disbursement_guard BEFORE UPDATE OR DELETE ON finance.company_disbursements FOR EACH ROW EXECUTE FUNCTION finance.guard_company_disbursement();
CREATE OR REPLACE FUNCTION finance.reject_company_disbursement_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Disbursement events are append-only' USING ERRCODE='55000'; END $$;
CREATE TRIGGER finance_company_disbursement_events_immutable BEFORE UPDATE OR DELETE ON finance.company_disbursement_events FOR EACH ROW EXECUTE FUNCTION finance.reject_company_disbursement_event_mutation();
REVOKE ALL ON finance.company_disbursements,finance.company_disbursement_events FROM PUBLIC;
REVOKE ALL ON FUNCTION finance.guard_company_disbursement() FROM PUBLIC;
REVOKE ALL ON FUNCTION finance.reject_company_disbursement_event_mutation() FROM PUBLIC;
COMMIT;
-- No public client write grants. Only server-side source resolvers, Super Admin decision
-- services, provider workers and verified provider callbacks may mutate payout state.
