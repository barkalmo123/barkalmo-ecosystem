create table if not exists academy_private.course_sessions (
 id uuid primary key default gen_random_uuid(),
 course_id uuid not null references academy_private.courses(id) on delete cascade,
 title text not null check (length(trim(title)) between 3 and 180),
 description text not null default '' check (length(description)<=4000),
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 timezone text not null default 'Africa/Nairobi' check (length(timezone) between 3 and 80),
 delivery_mode text not null check (delivery_mode in ('online','hybrid','in_person')),
 meeting_url text,
 location text,
 facilitator_name text,
 status text not null default 'scheduled' check (status in ('scheduled','cancelled','completed')),
 created_by_account_id uuid not null,
 updated_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 check (ends_at > starts_at),
 check (meeting_url is null or length(meeting_url)<=1000),
 check (location is null or length(location)<=500)
);
create index if not exists academy_sessions_course_start_idx on academy_private.course_sessions(course_id,starts_at);
create table if not exists academy_private.session_attendance (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references academy_private.course_sessions(id) on delete cascade,
 enrollment_id uuid not null references academy_private.enrollments(id) on delete cascade,
 learner_account_id uuid not null,
 status text not null check (status in ('present','absent','late','excused')),
 notes text not null default '' check (length(notes)<=1000),
 marked_by_account_id uuid not null,
 marked_at timestamptz not null default now(),
 unique(session_id,enrollment_id)
);
create index if not exists academy_attendance_learner_idx on academy_private.session_attendance(learner_account_id,marked_at desc);
alter table academy_private.course_sessions enable row level security;
alter table academy_private.course_sessions force row level security;
alter table academy_private.session_attendance enable row level security;
alter table academy_private.session_attendance force row level security;
