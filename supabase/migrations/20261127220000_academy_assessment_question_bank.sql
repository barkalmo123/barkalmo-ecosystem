-- Course-scoped tutor question bank. Answer keys remain in the private schema and are never
-- included by learner assessment endpoints.
create table if not exists academy_private.assessment_question_bank (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references academy_private.courses(id) on delete cascade,
  created_by_account_id uuid not null,
  prompt text not null check (length(btrim(prompt)) between 1 and 1200),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 8),
  correct_option_id text not null,
  points numeric(8,2) not null default 1 check (points > 0 and points <= 100),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assessment_question_bank_correct_option_check
    check (exists (select 1 from jsonb_array_elements(options) o where o->>'id'=correct_option_id))
);
create index if not exists assessment_question_bank_course_idx
  on academy_private.assessment_question_bank(course_id, created_at desc);
create index if not exists assessment_question_bank_creator_idx
  on academy_private.assessment_question_bank(created_by_account_id, created_at desc);
alter table academy_private.assessment_question_bank enable row level security;
alter table academy_private.assessment_question_bank force row level security;
revoke all on academy_private.assessment_question_bank from public, anon, authenticated;
