create schema if not exists analytics_private;

create table if not exists analytics_private.analysis_submissions (
 id uuid primary key,
 uploader_account_id text not null,
 module_id text not null references access_private.analytics_module_catalog(module_id),
 department_id text,
 period_start date not null,
 period_end date not null,
 title text not null check(length(trim(title)) between 3 and 160),
 description text not null default '' check(length(description) <= 2000),
 original_file_name text not null check(length(original_file_name) between 1 and 160),
 mime_type text not null check(mime_type in ('text/csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/json','application/pdf')),
 size_bytes bigint not null check(size_bytes between 1 and 8388608),
 sha256 text check(sha256 is null or sha256 ~ '^[a-f0-9]{64}$'),
 storage_key text not null unique,
 status text not null default 'pending_upload' check(status in ('pending_upload','pending_review','approved','rejected','quarantined','withdrawn')),
 scanner_verdict text check(scanner_verdict is null or scanner_verdict in ('clean','suspicious','malicious','failed')),
 scanner_checked_at timestamptz,
 reviewer_account_id text,
 reviewed_at timestamptz,
 review_notes text check(review_notes is null or length(review_notes) <= 2000),
 version integer not null default 1 check(version > 0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(period_end >= period_start),
 check(reviewer_account_id is null or reviewer_account_id <> uploader_account_id),
 check((status in ('approved','rejected') and reviewer_account_id is not null and reviewed_at is not null) or status not in ('approved','rejected'))
);

create index if not exists analysis_submissions_module_status_created_idx
 on analytics_private.analysis_submissions(module_id,status,created_at desc);
create index if not exists analysis_submissions_department_period_idx
 on analytics_private.analysis_submissions(department_id,period_start,period_end);
create index if not exists analysis_submissions_uploader_created_idx
 on analytics_private.analysis_submissions(uploader_account_id,created_at desc);

create table if not exists analytics_private.analysis_submission_events (
 id uuid primary key,
 submission_id uuid not null references analytics_private.analysis_submissions(id) on delete restrict,
 actor_account_id text not null,
 event_type text not null check(event_type in ('upload_initialized','scan_clean','scan_rejected','review_approved','review_rejected','downloaded','withdrawn')),
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists analysis_submission_events_submission_created_idx
 on analytics_private.analysis_submission_events(submission_id,created_at desc);

alter table analytics_private.analysis_submissions enable row level security;
alter table analytics_private.analysis_submissions force row level security;
alter table analytics_private.analysis_submission_events enable row level security;
alter table analytics_private.analysis_submission_events force row level security;
revoke all on schema analytics_private from public,anon,authenticated;
revoke all on all tables in schema analytics_private from public,anon,authenticated;
grant usage on schema analytics_private to barkalmo_backend;
grant select,insert,update on analytics_private.analysis_submissions to barkalmo_backend;
grant select,insert on analytics_private.analysis_submission_events to barkalmo_backend;
create policy analytics_submissions_backend_all on analytics_private.analysis_submissions for all to barkalmo_backend using (true) with check (true);
create policy analytics_submission_events_backend_all on analytics_private.analysis_submission_events for all to barkalmo_backend using (true) with check (true);
