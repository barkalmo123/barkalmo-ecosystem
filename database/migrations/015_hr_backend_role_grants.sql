-- Grant the shared server-side backend access to the isolated HR schema.
-- The role remains non-superuser and does not bypass RLS.
grant usage on schema hr_private to barkalmo_backend;
grant select,insert,update,delete on all tables in schema hr_private to barkalmo_backend;
grant usage,select on all sequences in schema hr_private to barkalmo_backend;
alter policy hr_app_departments_all on hr_private.departments to barkalmo_backend;
alter policy hr_app_employees_all on hr_private.employees to barkalmo_backend;
alter policy hr_app_audit_read on hr_private.audit_events to barkalmo_backend;
alter policy hr_app_audit_append on hr_private.audit_events to barkalmo_backend;
alter policy hr_app_onboarding_cases_all on hr_private.onboarding_cases to barkalmo_backend;
alter policy hr_app_onboarding_documents_all on hr_private.onboarding_documents to barkalmo_backend;
alter policy hr_app_onboarding_equipment_all on hr_private.onboarding_equipment to barkalmo_backend;
alter policy hr_app_employee_exit_all on hr_private.employee_exit_cases to barkalmo_backend;
