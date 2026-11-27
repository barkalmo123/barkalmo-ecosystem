alter table academy_private.assessment_attempts
  add column if not exists status text not null default 'submitted'
    check (status in ('active','submitted','expired','abandoned'));
update academy_private.assessment_attempts
set status='submitted'
where submitted_at is not null and status='active';
create index if not exists academy_assessment_active_attempt_idx
  on academy_private.assessment_attempts(assessment_id,enrollment_id,started_at)
  where status='active';
