-- Generic typed records used by the dedicated HR product repositories.
-- Apply only to the dedicated Barkalmo HR database after migrations 009–014.
create table if not exists hr_private.domain_records (
 domain_key text not null check(domain_key ~ '^[a-z][a-z0-9_]{1,63}$'),
 record_id uuid not null,
 employee_id uuid,
 department_id uuid,
 period_key text,
 status text,
 version integer not null default 1 check(version>0),
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_by uuid,
 updated_at timestamptz,
 primary key(domain_key,record_id)
);
create index if not exists hr_domain_records_employee_idx
 on hr_private.domain_records(domain_key,employee_id,created_at desc);
create index if not exists hr_domain_records_department_idx
 on hr_private.domain_records(domain_key,department_id,status,created_at desc);
create index if not exists hr_domain_records_period_idx
 on hr_private.domain_records(domain_key,period_key,status,created_at desc);
create index if not exists hr_domain_records_payload_gin_idx
 on hr_private.domain_records using gin(payload);
alter table hr_private.domain_records enable row level security;
drop policy if exists hr_app_domain_records_all on hr_private.domain_records;
create policy hr_app_domain_records_all on hr_private.domain_records
 for all to barkalmo_hr_app using(true) with check(true);
revoke all on hr_private.domain_records from public;
grant select,insert,update,delete on hr_private.domain_records to barkalmo_hr_app;
