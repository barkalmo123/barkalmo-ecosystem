create table if not exists careers_private.assessments (
 id uuid primary key default gen_random_uuid(),
 application_id uuid not null references careers_private.applications(id) on delete restrict,
 title text not null check(length(title) between 3 and 160),
 instructions text not null check(length(instructions) between 1 and 8000),
 due_at timestamptz not null,
 status text not null default 'assigned' check(status in ('assigned','submitted','reviewed','cancelled')),
 outcome text check(outcome in ('passed','needs_revision','not_passed')),
 candidate_feedback text check(candidate_feedback is null or length(candidate_feedback)<=2000),
 feedback_published_at timestamptz,
 reviewer_note text check(reviewer_note is null or length(reviewer_note)<=2000),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(feedback_published_at is null or candidate_feedback is not null)
);
create table if not exists careers_private.assessment_submissions (
 id uuid primary key default gen_random_uuid(),
 assessment_id uuid not null unique references careers_private.assessments(id) on delete restrict,
 applicant_id uuid not null,
 response_text text not null check(length(response_text) between 1 and 12000),
 submitted_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists careers_assessments_application_idx on careers_private.assessments(application_id,due_at);
create index if not exists careers_assessment_submissions_owner_idx on careers_private.assessment_submissions(applicant_id,submitted_at);
alter table careers_private.assessments enable row level security;
alter table careers_private.assessments force row level security;
alter table careers_private.assessment_submissions enable row level security;
alter table careers_private.assessment_submissions force row level security;
revoke all on careers_private.assessments,careers_private.assessment_submissions from public,anon,authenticated;
grant select,insert,update on careers_private.assessments to barkalmo_backend;
grant select,insert,update on careers_private.assessment_submissions to barkalmo_backend;
create policy careers_assessments_backend_all on careers_private.assessments for all to barkalmo_backend using(true) with check(true);
create policy careers_assessment_submissions_backend_all on careers_private.assessment_submissions for all to barkalmo_backend using(true) with check(true);