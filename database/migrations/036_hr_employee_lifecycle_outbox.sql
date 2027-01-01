-- Dedicated HR database only. Do not apply to the central ecosystem database.
create table if not exists hr_private.employee_lifecycle_outbox (
 id uuid primary key,
 idempotency_key varchar(240) not null unique check(length(idempotency_key) between 1 and 240),
 employee_id uuid not null references hr_private.employees(id) on delete restrict,
 event_type text not null check(event_type in ('employee.created','employee.onboarding_started','employee.activated','employee.department_transferred','employee.status_changed','employee.exit_started','employee.terminated','employee.retired')),
 lifecycle_version integer not null check(lifecycle_version > 0),
 employee_status text not null check(employee_status in ('onboarding','active','on_leave','resigned','terminated','retired')),
 department_id uuid,
 position_id uuid,
 manager_employee_id uuid,
 effective_at timestamptz,
 source_reference text,
 delivery_state text not null default 'pending' check(delivery_state in ('pending','retrying','delivered','dead')),
 attempts integer not null default 0 check(attempts >= 0),
 next_attempt_at timestamptz not null default now(),
 delivered_consumers jsonb not null default '[]'::jsonb check(jsonb_typeof(delivered_consumers)='array'),
 failures jsonb not null default '[]'::jsonb check(jsonb_typeof(failures)='array'),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 delivered_at timestamptz,
 version integer not null default 1 check(version > 0)
);
create index if not exists hr_employee_lifecycle_outbox_due_idx
 on hr_private.employee_lifecycle_outbox(next_attempt_at,created_at,id)
 where delivery_state in ('pending','retrying');
alter table hr_private.employee_lifecycle_outbox enable row level security;
alter table hr_private.employee_lifecycle_outbox force row level security;
revoke all on hr_private.employee_lifecycle_outbox from public;
grant select,insert,update on hr_private.employee_lifecycle_outbox to barkalmo_hr_app;
drop policy if exists hr_app_employee_lifecycle_outbox_all on hr_private.employee_lifecycle_outbox;
create policy hr_app_employee_lifecycle_outbox_all on hr_private.employee_lifecycle_outbox
 for all to barkalmo_hr_app using(true) with check(true);
