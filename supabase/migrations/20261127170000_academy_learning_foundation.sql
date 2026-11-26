-- Academy is a separate learning product within the Ecosystem. LMS School remains separate.
create schema if not exists academy_private;
revoke all on schema academy_private from public, anon, authenticated;
grant usage on schema academy_private to service_role;

create table if not exists academy_private.courses (
 id uuid primary key default gen_random_uuid(),
 course_key text not null unique check (course_key ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
 title text not null check (length(title) between 3 and 160),
 category text not null,
 level text not null check (level in ('beginner','intermediate','expert')),
 description text not null default '',
 tutor_name text,
 price_amount numeric(12,2) not null check (price_amount >= 0),
 currency char(3) not null default 'KES',
 duration_weeks integer not null default 4 check (duration_weeks between 1 and 104),
 published boolean not null default false,
 sort_order integer not null default 100,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists academy_private.course_modules (
 id uuid primary key default gen_random_uuid(),
 course_id uuid not null references academy_private.courses(id) on delete cascade,
 module_number integer not null check (module_number between 1 and 104),
 title text not null check (length(title) between 2 and 160),
 summary text not null default '',
 unique(course_id,module_number)
);
create table if not exists academy_private.lessons (
 id uuid primary key default gen_random_uuid(),
 module_id uuid not null references academy_private.course_modules(id) on delete cascade,
 lesson_number integer not null check (lesson_number between 1 and 200),
 title text not null check (length(title) between 2 and 160),
 content jsonb not null default '{}'::jsonb,
 estimated_minutes integer check (estimated_minutes between 1 and 600),
 published boolean not null default false,
 unique(module_id,lesson_number)
);
create table if not exists academy_private.enrollments (
 id uuid primary key default gen_random_uuid(),
 learner_account_id uuid not null,
 course_id uuid not null references academy_private.courses(id),
 status text not null default 'awaiting_payment' check (status in ('awaiting_payment','active','completed','cancelled','refunded')),
 payment_reference text,
 enrolled_at timestamptz not null default now(),
 activated_at timestamptz,
 completed_at timestamptz,
 unique(learner_account_id,course_id)
);
create table if not exists academy_private.lesson_progress (
 enrollment_id uuid not null references academy_private.enrollments(id) on delete cascade,
 lesson_id uuid not null references academy_private.lessons(id) on delete cascade,
 status text not null default 'not_started' check (status in ('not_started','in_progress','completed')),
 started_at timestamptz,
 completed_at timestamptz,
 updated_at timestamptz not null default now(),
 primary key(enrollment_id,lesson_id)
);
create table if not exists academy_private.quiz_attempts (
 id uuid primary key default gen_random_uuid(),
 enrollment_id uuid not null references academy_private.enrollments(id) on delete cascade,
 assessment_key text not null,
 answers jsonb not null default '{}'::jsonb,
 score numeric(5,2) check (score between 0 and 100),
 passed boolean,
 submitted_at timestamptz not null default now()
);
create table if not exists academy_private.certificates (
 id uuid primary key default gen_random_uuid(),
 enrollment_id uuid not null unique references academy_private.enrollments(id),
 certificate_number text not null unique,
 issued_at timestamptz not null default now(),
 revoked_at timestamptz
);

create index if not exists academy_enrollments_learner_idx on academy_private.enrollments(learner_account_id,enrolled_at desc);
create index if not exists academy_modules_course_idx on academy_private.course_modules(course_id,module_number);
create index if not exists academy_lessons_module_idx on academy_private.lessons(module_id,lesson_number);
create index if not exists academy_progress_enrollment_idx on academy_private.lesson_progress(enrollment_id,status);

do $$
declare t text;
begin
 foreach t in array array['courses','course_modules','lessons','enrollments','lesson_progress','quiz_attempts','certificates'] loop
  execute format('alter table academy_private.%I enable row level security',t);
  execute format('alter table academy_private.%I force row level security',t);
  execute format('revoke all on academy_private.%I from public, anon, authenticated',t);
  execute format('grant select,insert,update,delete on academy_private.%I to service_role',t);
 end loop;
end $$;

insert into academy_private.courses(course_key,title,category,level,description,tutor_name,price_amount,currency,duration_weeks,published,sort_order)
values
 ('digital-marketing-beginner','Digital Marketing — Beginner','Digital Marketing','beginner','Foundational digital marketing course delivered in four weekly modules.','Agnes Adongo',3000,'KES',4,true,10),
 ('digital-marketing-intermediate','Digital Marketing — Intermediate','Digital Marketing','intermediate','Intermediate digital marketing course delivered in four weekly modules.','Agnes Adongo',6000,'KES',4,true,20),
 ('digital-marketing-expert','Digital Marketing — Expert','Digital Marketing','expert','Advanced digital marketing course delivered in four weekly modules.','Agnes Adongo',7000,'KES',4,true,30)
on conflict(course_key) do update set title=excluded.title,category=excluded.category,level=excluded.level,description=excluded.description,tutor_name=excluded.tutor_name,price_amount=excluded.price_amount,currency=excluded.currency,duration_weeks=excluded.duration_weeks,published=excluded.published,sort_order=excluded.sort_order,updated_at=now();

insert into academy_private.course_modules(course_id,module_number,title)
select c.id,n,'Week '||n
from academy_private.courses c cross join generate_series(1,4) n
where c.course_key like 'digital-marketing-%'
on conflict(course_id,module_number) do nothing;
