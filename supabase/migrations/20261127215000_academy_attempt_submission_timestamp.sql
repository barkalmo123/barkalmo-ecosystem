-- Active attempts are not submissions; only the submit transition sets submitted_at.
alter table academy_private.assessment_attempts
  alter column submitted_at drop default;
