-- PROPOSAL ONLY. Review and approve after migrations 032 and 033.
-- Stores one-time callback-token hashes and asynchronous Daraja status-query correlation.
-- Never store the bearer callback token or beneficiary data in this table.
BEGIN;
CREATE TABLE finance.mpesa_status_query_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 disbursement_id uuid NOT NULL REFERENCES finance.company_disbursements(id) ON DELETE RESTRICT,
 provider_reference text NOT NULL,
 transaction_receipt text NOT NULL CHECK(transaction_receipt ~ '^[A-Za-z0-9]{6,20}$'),
 amount_minor bigint NOT NULL CHECK(amount_minor > 0),
 currency char(3) NOT NULL CHECK(currency = 'KES'),
 callback_token_sha256 char(64) NOT NULL UNIQUE CHECK(callback_token_sha256 ~ '^[0-9a-f]{64}$'),
 query_originator_conversation_id text,
 query_conversation_id text,
 state text NOT NULL DEFAULT 'created' CHECK(state IN ('created','pending','verified','rejected','timed_out')),
 result_code text,
 result_description text,
 verified_event_id text,
 provider_paid_at timestamptz,
 evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 acknowledged_at timestamptz,
 completed_at timestamptz,
 CONSTRAINT mpesa_status_query_attempt_corr_uq UNIQUE(query_originator_conversation_id,query_conversation_id),
 CONSTRAINT mpesa_status_query_attempt_paid_check CHECK(state <> 'verified' OR (verified_event_id IS NOT NULL AND provider_paid_at IS NOT NULL AND completed_at IS NOT NULL))
);
CREATE INDEX mpesa_status_query_attempt_disbursement_idx
 ON finance.mpesa_status_query_attempts(disbursement_id,created_at DESC);
CREATE INDEX mpesa_status_query_attempt_pending_idx
 ON finance.mpesa_status_query_attempts(state,created_at)
 WHERE state IN ('created','pending');
REVOKE ALL ON finance.mpesa_status_query_attempts FROM PUBLIC;
COMMIT;
-- Runtime roles receive only the narrow grants required by the reviewed callback worker.
-- The status callback must lock a pending attempt, verify receipt/amount/currency and query
-- correlation, and update this row plus company_disbursements in one transaction.
