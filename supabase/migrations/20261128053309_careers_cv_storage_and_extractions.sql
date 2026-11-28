create table if not exists careers_private.candidate_cv_files (
 id uuid primary key default gen_random_uuid(),
 owner_account_id uuid not null,
 object_path text not null unique,
 original_filename text not null check(length(original_filename) between 1 and 160),
 mime_type text not null check(mime_type in ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
 size_bytes bigint not null check(size_bytes between 1 and 8388608),
 status text not null default 'pending_upload' check(status in ('pending_upload','scanned_clean','rejected','deleted')),
 checksum text,
 rejection_reason text,
 scanned_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists careers_candidate_cv_owner_idx on careers_private.candidate_cv_files(owner_account_id,created_at desc);
create table if not exists careers_private.candidate_cv_extractions (
 id uuid primary key default gen_random_uuid(),
 file_id uuid not null references careers_private.candidate_cv_files(id) on delete cascade,
 owner_account_id uuid not null,
 extracted_sections jsonb not null check(jsonb_typeof(extracted_sections)='object' and pg_column_size(extracted_sections)<=65536),
 confidence numeric(4,3) check(confidence is null or confidence between 0 and 1),
 status text not null default 'awaiting_candidate_confirmation' check(status in ('awaiting_candidate_confirmation','confirmed','discarded')),
 confirmed_sections jsonb,
 created_at timestamptz not null default now(),
 confirmed_at timestamptz
);
create index if not exists careers_cv_extractions_owner_idx on careers_private.candidate_cv_extractions(owner_account_id,created_at desc);
alter table careers_private.candidate_cv_files enable row level security;
alter table careers_private.candidate_cv_files force row level security;
alter table careers_private.candidate_cv_extractions enable row level security;
alter table careers_private.candidate_cv_extractions force row level security;
revoke all on careers_private.candidate_cv_files,careers_private.candidate_cv_extractions from public,anon,authenticated;
grant select,insert,update,delete on careers_private.candidate_cv_files to barkalmo_backend;
grant select,insert,update on careers_private.candidate_cv_extractions to barkalmo_backend;
create policy careers_cv_files_backend_all on careers_private.candidate_cv_files for all to barkalmo_backend using(true) with check(true);
create policy careers_cv_extractions_backend_all on careers_private.candidate_cv_extractions for all to barkalmo_backend using(true) with check(true);
