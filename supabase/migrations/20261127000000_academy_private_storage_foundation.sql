insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('academy-private','academy-private',false,26214400,array['application/pdf','image/jpeg','image/png','video/mp4'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create table if not exists academy_private.file_assets (
 id uuid primary key default gen_random_uuid(),
 purpose text not null check (purpose in ('lesson_material','payment_receipt')),
 owner_account_id uuid not null,
 course_id uuid references academy_private.courses(id) on delete cascade,
 lesson_id uuid references academy_private.lessons(id) on delete cascade,
 enrollment_id uuid references academy_private.enrollments(id) on delete cascade,
 payment_submission_id uuid references academy_private.payment_submissions(id) on delete cascade,
 bucket_id text not null default 'academy-private' check (bucket_id='academy-private'),
 object_path text not null unique,
 original_filename text not null check (length(original_filename) between 1 and 180),
 mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png','video/mp4')),
 size_bytes bigint not null check (size_bytes between 1 and 26214400),
 status text not null default 'pending' check (status in ('pending','available','quarantined','deleted')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint academy_file_asset_purpose_target check (
  (purpose='lesson_material' and course_id is not null and lesson_id is not null and enrollment_id is null and payment_submission_id is null)
  or
  (purpose='payment_receipt' and course_id is null and lesson_id is null and enrollment_id is not null and payment_submission_id is not null)
 )
);
create index if not exists academy_file_assets_owner_idx on academy_private.file_assets(owner_account_id,created_at desc);
create index if not exists academy_file_assets_lesson_idx on academy_private.file_assets(lesson_id) where purpose='lesson_material';
create index if not exists academy_file_assets_payment_idx on academy_private.file_assets(payment_submission_id) where purpose='payment_receipt';
alter table academy_private.file_assets enable row level security;
alter table academy_private.file_assets force row level security;
revoke all on academy_private.file_assets from anon, authenticated;
