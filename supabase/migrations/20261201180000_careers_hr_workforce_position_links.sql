-- Link Careers vacancies to authoritative HR department and position records.
alter table careers_private.vacancies
 add column if not exists position_id uuid,
 add column if not exists department_id uuid,
 add column if not exists workforce_requisition_key text,
 add column if not exists workforce_approved_at timestamptz,
 add column if not exists workforce_approved_by uuid,
 add column if not exists workforce_approval_reason text;
create unique index if not exists careers_vacancies_workforce_requisition_key_uq
 on careers_private.vacancies(workforce_requisition_key)
 where workforce_requisition_key is not null;
create index if not exists careers_vacancies_hr_position_idx
 on careers_private.vacancies(department_id,position_id,status)
 where position_id is not null;
create unique index if not exists hr_workforce_requisition_idempotency_uq
 on hr_private.domain_records((payload->>'idempotencyKey'))
 where domain_key='workforce_requisition';
comment on column careers_private.vacancies.position_id is 'Authoritative position UUID from the HR workforce catalogue.';
comment on column careers_private.vacancies.department_id is 'Authoritative department UUID from the HR department catalogue.';
comment on column careers_private.vacancies.workforce_requisition_key is 'Idempotency key shared with the HR workforce requisition record.';
comment on column careers_private.vacancies.workforce_approved_at is 'HR approval timestamp; linked vacancies cannot be published before approval.';
