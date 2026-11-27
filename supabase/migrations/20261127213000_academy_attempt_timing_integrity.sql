-- Persist server-issued assessment windows and learner AI-use declarations.
alter table academy_private.assessment_attempts
  add column if not exists started_at timestamptz,
  add column if not exists deadline_at timestamptz,
  add column if not exists ai_use_declaration text,
  add column if not exists integrity_review_status text not null default 'not_required'
    check (integrity_review_status in ('not_required','pending','reviewed','flagged')),
  add column if not exists integrity_review_note text;
create index if not exists academy_assessment_attempt_deadline_idx
  on academy_private.assessment_attempts(deadline_at)
  where deadline_at is not null;
