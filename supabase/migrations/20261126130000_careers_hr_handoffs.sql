create table if not exists careers_private.hire_handoffs (
 id uuid primary key default gen_random_uuid(),
 application_id uuid not null references careers_private.applications(id) on delete restrict,
 offer_id uuid not null unique references careers_private.offers(id) on delete restrict,
 applicant_id uuid not null,
 department_id uuid,
 position_id text,
 status text not null default 'awaiting_hr_routing'
  check(status in ('awaiting_hr_routing','pending_hr_onboarding','received_by_hr','completed','cancelled')),
 routed_by uuid,
 routed_at timestamptz,
 received_at timestamptz,
 completed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(application_id,offer_id),
 check((status='awaiting_hr_routing') or department_id is not null),
 check((status not in ('pending_hr_onboarding','received_by_hr','completed')) or routed_at is not null)
);
create index if not exists careers_hire_handoffs_status_idx on careers_private.hire_handoffs(status,created_at desc);
create index if not exists careers_hire_handoffs_department_idx on careers_private.hire_handoffs(department_id,status);
alter table careers_private.hire_handoffs enable row level security;
alter table careers_private.hire_handoffs force row level security;
revoke all on careers_private.hire_handoffs from public,anon,authenticated;
grant select,insert,update on careers_private.hire_handoffs to barkalmo_backend;
create policy careers_hire_handoffs_backend_all on careers_private.hire_handoffs for all to barkalmo_backend using(true) with check(true);