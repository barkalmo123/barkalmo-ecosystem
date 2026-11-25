-- HR query index and trigger-function hardening.
create index if not exists employees_manager_employee_idx
  on hr_private.employees(manager_employee_id)
  where manager_employee_id is not null;

alter function hr_private.reject_audit_mutation()
  set search_path = pg_catalog, hr_private;
revoke all on function hr_private.reject_audit_mutation() from public;
