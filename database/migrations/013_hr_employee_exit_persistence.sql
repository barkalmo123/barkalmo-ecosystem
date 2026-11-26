-- Employee exit cases in the central database's isolated HR schema; apply after 009 and 012.
create table if not exists hr_private.employee_exit_cases (
 id uuid primary key,
 employee_id uuid not null references hr_private.employees(id),
 department_id uuid references hr_private.departments(id),
 job_title varchar(160),
 exit_type text not null check (exit_type in ('resignation','termination','retirement')),
 status text not null check (status in ('planned','approved','effective','cancelled')),
 requested_effective_at timestamptz not null,
 notice_period_days integer not null default 0 check (notice_period_days between 0 and 365),
 reason text not null,
 replacement_required boolean not null default false,
 clearance_items jsonb not null default '[]'::jsonb check(jsonb_typeof(clearance_items)='array'),
 final_payroll_review jsonb not null default '{"status":"pending"}'::jsonb,
 revocation jsonb not null default '{"status":"not_started"}'::jsonb,
 careers jsonb not null default '{"status":"not_requested"}'::jsonb,
 decision text,
 decision_reason text,
 decided_by uuid,
 decided_at timestamptz,
 effective_at timestamptz,
 processed_at timestamptz,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 version integer not null default 1 check(version>0)
);
create index if not exists hr_employee_exit_status_date_idx
 on hr_private.employee_exit_cases(status,requested_effective_at,id);
create index if not exists hr_employee_exit_employee_idx
 on hr_private.employee_exit_cases(employee_id,created_at desc);
alter table hr_private.employees add column if not exists exit_case_id uuid;
do $$ begin
 if not exists(select 1 from pg_constraint where conname='employees_exit_case_fk') then
  alter table hr_private.employees add constraint employees_exit_case_fk
   foreign key(exit_case_id) references hr_private.employee_exit_cases(id);
 end if;
end $$;
create unique index if not exists employees_exit_case_unique_idx
 on hr_private.employees(exit_case_id) where exit_case_id is not null;
alter table hr_private.employee_exit_cases enable row level security;
drop policy if exists hr_app_employee_exit_all on hr_private.employee_exit_cases;
create policy hr_app_employee_exit_all on hr_private.employee_exit_cases
 for all to barkalmo_hr_app using(true) with check(true);
revoke all on hr_private.employee_exit_cases from public;
