alter table careers_private.candidate_cv_files
 add column if not exists consented_at timestamptz not null default now(),
 add column if not exists consent_version text not null default 'careers-cv-v1';
alter table careers_private.candidate_cv_extractions
 add column if not exists ai_processing_consented_at timestamptz not null default now();
