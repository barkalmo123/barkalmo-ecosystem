-- Harden private commerce trigger function resolution.
-- All commerce tables remain backend-only: no anon/authenticated grants or Data API exposure.
begin;
alter function commerce.reject_ledger_mutation() set search_path = pg_catalog, commerce;
alter function commerce.reject_inventory_mutation() set search_path = pg_catalog, commerce;
alter function commerce.guard_financial_journal_line() set search_path = pg_catalog, commerce;
alter function commerce.guard_financial_journal_header() set search_path = pg_catalog, commerce;
commit;
