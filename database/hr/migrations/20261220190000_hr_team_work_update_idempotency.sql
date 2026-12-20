-- Transactional idempotency for offline employee task updates.
-- Apply only to the dedicated Barkalmo HR database after 030_hr_domain_records.sql.
create table if not exists hr_private.team_work_update_operations (
 actor_id uuid not null,
 operation_id uuid not null,
 request_hash text not null check(request_hash ~ '^[a-f0-9]{64}$'),
 response_payload jsonb not null check(jsonb_typeof(response_payload)='object'),
 created_at timestamptz not null default now(),
 primary key(actor_id,operation_id)
);
alter table hr_private.team_work_update_operations enable row level security;
drop policy if exists hr_app_team_work_update_operations_all on hr_private.team_work_update_operations;
create policy hr_app_team_work_update_operations_all
 on hr_private.team_work_update_operations for all to barkalmo_hr_app
 using(true) with check(true);
revoke all on hr_private.team_work_update_operations from public;
grant usage on schema hr_private to barkalmo_hr_app;
grant insert on hr_private.audit_events to barkalmo_hr_app;
grant select,insert on hr_private.team_work_update_operations to barkalmo_hr_app;

-- A BIGSERIAL audit identity uses a separate sequence; grant only when that sequence exists.
do $grant$ begin
 if to_regclass('hr_private.audit_events_id_seq') is not null then
  grant usage, select on sequence hr_private.audit_events_id_seq to barkalmo_hr_app;
 end if;
end $grant$;
