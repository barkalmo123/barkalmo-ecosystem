-- HR product RLS policy set.
-- Enable only after reviewing that all HR API traffic uses barkalmo_hr_app.
alter table hr_private.departments enable row level security;
alter table hr_private.employees enable row level security;
alter table hr_private.audit_events enable row level security;

create policy hr_app_departments_all
  on hr_private.departments for all to barkalmo_hr_app
  using (true) with check (true);

create policy hr_app_employees_all
  on hr_private.employees for all to barkalmo_hr_app
  using (true) with check (true);

create policy hr_app_audit_read
  on hr_private.audit_events for select to barkalmo_hr_app
  using (true);

create policy hr_app_audit_append
  on hr_private.audit_events for insert to barkalmo_hr_app
  with check (true);

-- No policies or grants are added for anon or authenticated.
-- The HR schema remains private and is accessed only by the authenticated API server.
