-- Pin trigger-function name resolution to trusted system catalog objects.
alter function investor_platform_private.guard_loan_offer_terms() set search_path = pg_catalog;
alter function investor_platform_private.reject_loan_offer_event_mutation() set search_path = pg_catalog;
