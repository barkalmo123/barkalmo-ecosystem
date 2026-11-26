-- HR product schema inside the single central Barkalmo Ecosystem database.
-- This role is non-login and is granted only to the server-side backend role.
do $ begin if not exists (select 1 from pg_roles where rolname='barkalmo_hr_app') then
 create role barkalmo_hr_app nologin inherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
end if; end $;
grant barkalmo_hr_app to barkalmo_backend;
create schema if not exists hr_private;
revoke all on schema hr_private from public;

create table if not exists hr_private.departments (
  id uuid primary key,
  name varchar(100) not null,
  code varchar(20) not null unique,
  description varchar(500) not null default '',
  status text not null check (status in ('active','archived')),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  created_by uuid not null,
  updated_at timestamptz,
  updated_by uuid,
  archived_at timestamptz,
  archived_by uuid,
  archive_reason text
);

create table if not exists hr_private.employees (
  id uuid primary key,
  account_id uuid unique,
  employee_number varchar(64) unique,
  position_id uuid,
  hire_handoff_id uuid unique,
  display_name varchar(160) not null,
  department_id uuid not null references hr_private.departments(id),
  job_title varchar(160) not null,
  manager_employee_id uuid references hr_private.employees(id),
  employment_type text not null check (employment_type in ('full_time','part_time','contract','intern','temporary')),
  status text not null check (status in ('onboarding','active','on_leave','resigned','terminated','retired')),
  start_date date,
  effective_at timestamptz,
  status_reason text,
  department_transfer_reason text,
  department_transferred_at timestamptz,
  department_transferred_by uuid,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  created_by uuid not null,
  updated_at timestamptz,
  updated_by uuid
);
create index if not exists employees_department_status_idx
  on hr_private.employees(department_id,status,created_at desc);
create index if not exists employees_directory_idx
  on hr_private.employees(created_at desc,id);

create table if not exists hr_private.audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  action text not null,
  target_id text not null,
  reason text not null,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists hr_audit_target_idx
  on hr_private.audit_events(target_id,occurred_at desc);

create or replace function hr_private.reject_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'HR audit events are append-only';
end;
$$;
drop trigger if exists hr_audit_events_no_update on hr_private.audit_events;
create trigger hr_audit_events_no_update before update or delete
on hr_private.audit_events for each row execute function hr_private.reject_audit_mutation();

revoke all on all tables in schema hr_private from public;
revoke all on all sequences in schema hr_private from public;
