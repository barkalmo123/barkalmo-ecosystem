-- Lesson-linked, timed Academy assessments and transparent AI-use policy metadata.
alter table academy_private.assessments
  add column if not exists lesson_id uuid references academy_private.lessons(id) on delete set null,
  add column if not exists duration_minutes integer,
  add column if not exists ai_use_policy text not null default 'allowed_with_disclosure'
    check (ai_use_policy in ('allowed_with_disclosure','prohibited','permitted_for_brainstorming','not_applicable')),
  add column if not exists integrity_mode text not null default 'standard'
    check (integrity_mode in ('standard','open_book','supervised','originality_review'));
alter table academy_private.assessments
  add constraint academy_assessment_duration_check
  check (duration_minutes is null or duration_minutes between 1 and 360);
create index if not exists academy_assessments_lesson_idx
  on academy_private.assessments(lesson_id) where lesson_id is not null;
