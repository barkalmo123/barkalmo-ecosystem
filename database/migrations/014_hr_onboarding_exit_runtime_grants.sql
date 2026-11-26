-- Runtime table privileges for the dedicated HR application role.
-- Row-level policies remain the authorization boundary; no anon/authenticated grants are added.
grant select,insert,update,delete on hr_private.onboarding_cases,
 hr_private.onboarding_documents,hr_private.onboarding_equipment,
 hr_private.employee_exit_cases to barkalmo_hr_app;
