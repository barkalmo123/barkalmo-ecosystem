-- Additive support for an optional, explicitly labelled legacy LMS test-data archive.
-- Does not import records, assign school roles, activate a tenant, or enable payment collection.
-- The legacy Supabase project remains read-only and separate from the Ecosystem database.

create table if not exists lms_school_private.school_staff_attendance (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  staff_id uuid references lms_school_private.school_staff(id) on delete set null,
  legacy_staff_user_id uuid,
  attendance_date date not null,
  status text not null,
  notes text,
  marked_by text,
  created_at timestamptz not null default now(),
  legacy_source_id uuid,
  unique (school_id, legacy_source_id)
);
create index if not exists school_staff_attendance_school_date_idx
  on lms_school_private.school_staff_attendance(school_id, attendance_date desc);

-- A flexible timetable/lesson record keeps old class/stream/subject/slot labels
-- intact when they cannot yet be mapped to canonical class and subject IDs.
create table if not exists lms_school_private.school_lessons (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  teacher_staff_id uuid references lms_school_private.school_staff(id) on delete set null,
  legacy_teacher_user_id uuid,
  class_label text,
  stream_label text,
  subject_label text,
  slot_label text,
  legacy_source_id uuid,
  source_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, legacy_source_id)
);
create index if not exists school_lessons_school_idx
  on lms_school_private.school_lessons(school_id, class_label, stream_label);

-- Link old user IDs to central accounts only after an explicit, verified match.
-- No legacy password hashes or raw email addresses are stored here.
create table if not exists lms_school_private.school_legacy_user_links (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  source_system text not null default 'legacy_lms',
  legacy_user_id uuid not null,
  legacy_role text,
  email_fingerprint text,
  central_account_id text references identity_private.accounts(id) on delete set null,
  link_status text not null default 'pending' check (link_status in ('pending','linked','ignored')),
  linked_by text,
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (school_id, source_system, legacy_user_id)
);
create index if not exists school_legacy_user_links_account_idx
  on lms_school_private.school_legacy_user_links(central_account_id);

-- Import bookkeeping makes future imports idempotent and auditable.
create table if not exists lms_school_private.school_legacy_import_batches (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  source_system text not null default 'legacy_lms',
  source_project_ref text not null,
  import_label text not null default 'test-data',
  status text not null default 'dry_run' check (status in ('dry_run','ready','committed','failed')),
  record_counts jsonb not null default '{}'::jsonb,
  created_by text,
  committed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists school_legacy_import_batches_school_idx
  on lms_school_private.school_legacy_import_batches(school_id, created_at desc);

create table if not exists lms_school_private.school_legacy_import_records (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references lms_school_private.school_legacy_import_batches(id) on delete cascade,
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  source_system text not null default 'legacy_lms',
  entity_type text not null,
  source_record_id text not null,
  target_record_id uuid,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'staged' check (status in ('staged','imported','skipped','failed')),
  error_code text,
  created_at timestamptz not null default now(),
  unique (school_id, source_system, entity_type, source_record_id)
);
create index if not exists school_legacy_import_records_batch_idx
  on lms_school_private.school_legacy_import_records(batch_id, status);

-- Preserve legacy activity as an archive, separate from trusted current audit events.
create table if not exists lms_school_private.school_legacy_activity (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references lms_school_private.schools(id) on delete cascade,
  legacy_source_id uuid not null,
  legacy_actor_user_id uuid,
  actor_account_id text references identity_private.accounts(id) on delete set null,
  actor_name text,
  actor_role text,
  action text,
  detail text,
  occurred_at timestamptz,
  imported_at timestamptz not null default now(),
  unique (school_id, legacy_source_id)
);
create index if not exists school_legacy_activity_school_time_idx
  on lms_school_private.school_legacy_activity(school_id, occurred_at desc);

do $$ declare t text; begin
  foreach t in array array[
    'school_staff_attendance',
    'school_lessons',
    'school_legacy_user_links',
    'school_legacy_import_batches',
    'school_legacy_import_records',
    'school_legacy_activity'
  ] loop
    execute format('alter table lms_school_private.%I enable row level security',t);
    execute format('alter table lms_school_private.%I force row level security',t);
    execute format('revoke all on table lms_school_private.%I from public, anon, authenticated',t);
    execute format('grant all on table lms_school_private.%I to service_role',t);
  end loop;
end $$;

grant usage on schema lms_school_private to service_role;
