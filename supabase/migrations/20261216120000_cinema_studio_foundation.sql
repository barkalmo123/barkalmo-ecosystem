-- Barkalmo Cinema Studio: account-owned project and generation foundation.
-- Provider secrets are deliberately not stored in this schema.
create table if not exists public.cinema_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled production',
  production_type text not null check (production_type in ('movie','video','reel','documentary','music','image','poster')),
  guidance text not null default '',
  settings jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','planning','queued','generating','ready','failed','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id, owner_id)
);
create index if not exists cinema_projects_owner_updated_idx on public.cinema_projects(owner_id, updated_at desc);

create table if not exists public.cinema_project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  foreign key(project_id, owner_id) references public.cinema_projects(id, owner_id) on delete cascade,
  storage_key text not null,
  original_name text not null,
  mime_type text not null,
  file_role text not null check (file_role in ('brief','script','reference_image','generated_asset')),
  scan_status text not null default 'pending' check (scan_status in ('pending','clean','rejected','error')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(storage_key)
);
create index if not exists cinema_project_files_owner_idx on public.cinema_project_files(owner_id, project_id);

create table if not exists public.cinema_scenes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  foreign key(project_id, owner_id) references public.cinema_projects(id, owner_id) on delete cascade,
  scene_number integer not null check (scene_number > 0),
  title text not null default '',
  prompt text not null default '',
  duration_seconds integer not null default 8 check (duration_seconds between 1 and 7200),
  settings jsonb not null default '{}'::jsonb,
  continuity_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id, scene_number),
  unique(id, project_id, owner_id)
);
create index if not exists cinema_scenes_owner_project_idx on public.cinema_scenes(owner_id, project_id, scene_number);

create table if not exists public.cinema_generation_jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  scene_id uuid,
  owner_id uuid not null references auth.users(id) on delete cascade,
  foreign key(project_id, owner_id) references public.cinema_projects(id, owner_id) on delete cascade,
  provider_key text not null,
  model_key text not null,
  provider_job_id text,
  idempotency_key text not null,
  status text not null default 'created' check (status in ('created','reserved','queued','running','succeeded','failed','cancelled','refunded')),
  progress integer not null default 0 check (progress between 0 and 100),
  estimated_cost numeric(14,4),
  reserved_credits integer not null default 0 check (reserved_credits >= 0),
  error_code text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, idempotency_key),
  unique(id, owner_id),
  unique(id, project_id, owner_id),
  foreign key(scene_id, project_id, owner_id) references public.cinema_scenes(id, project_id, owner_id)
);
create index if not exists cinema_jobs_owner_created_idx on public.cinema_generation_jobs(owner_id, created_at desc);
create index if not exists cinema_jobs_status_idx on public.cinema_generation_jobs(status, created_at);

create table if not exists public.cinema_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  job_id uuid,
  owner_id uuid not null references auth.users(id) on delete cascade,
  foreign key(project_id, owner_id) references public.cinema_projects(id, owner_id) on delete cascade,
  storage_key text not null unique,
  media_type text not null check (media_type in ('image','video','audio','subtitle','storyboard','other')),
  duration_seconds numeric(12,3),
  width integer,
  height integer,
  file_size_bytes bigint,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key(job_id, project_id, owner_id) references public.cinema_generation_jobs(id, project_id, owner_id)
);
create index if not exists cinema_assets_owner_project_idx on public.cinema_assets(owner_id, project_id, created_at desc);

-- Admin policy contains non-secret provider capability/config metadata only.
-- Secret values belong in the server secret manager / encrypted secret references.
create table if not exists public.cinema_provider_configs (
  provider_key text not null,
  model_key text not null,
  enabled boolean not null default false,
  capabilities jsonb not null default '{}'::jsonb,
  secret_reference text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key(provider_key, model_key)
);

create table if not exists public.cinema_plan_entitlements (
  plan_key text primary key,
  enabled boolean not null default true,
  max_video_seconds integer not null default 0 check (max_video_seconds >= 0),
  monthly_credits integer not null default 0 check (monthly_credits >= 0),
  max_resolution text not null default '720p',
  storage_limit_bytes bigint not null default 0 check (storage_limit_bytes >= 0),
  allow_long_form boolean not null default false,
  policy jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.cinema_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid references public.cinema_generation_jobs(id) on delete set null,
  payment_reference text,
  entry_type text not null check (entry_type in ('grant','reserve','consume','release','refund','purchase','adjustment')),
  credits integer not null check (credits <> 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key(job_id, owner_id) references public.cinema_generation_jobs(id, owner_id)
);
create index if not exists cinema_credit_ledger_owner_created_idx on public.cinema_credit_ledger(owner_id, created_at desc);

alter table public.cinema_projects enable row level security;
alter table public.cinema_project_files enable row level security;
alter table public.cinema_scenes enable row level security;
alter table public.cinema_generation_jobs enable row level security;
alter table public.cinema_assets enable row level security;
alter table public.cinema_provider_configs enable row level security;
alter table public.cinema_plan_entitlements enable row level security;
alter table public.cinema_credit_ledger enable row level security;

-- Owner-scoped browser access is read/write for project planning records only.
-- Job, asset, ledger, provider and entitlement writes are server-controlled.
drop policy if exists cinema_projects_owner_all on public.cinema_projects;
create policy cinema_projects_owner_all on public.cinema_projects for all to authenticated
using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists cinema_project_files_owner_read on public.cinema_project_files;
create policy cinema_project_files_owner_read on public.cinema_project_files for select to authenticated using (owner_id = auth.uid());
drop policy if exists cinema_scenes_owner_all on public.cinema_scenes;
create policy cinema_scenes_owner_all on public.cinema_scenes for all to authenticated
using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists cinema_jobs_owner_read on public.cinema_generation_jobs;
create policy cinema_jobs_owner_read on public.cinema_generation_jobs for select to authenticated using (owner_id = auth.uid());
drop policy if exists cinema_assets_owner_read on public.cinema_assets;
create policy cinema_assets_owner_read on public.cinema_assets for select to authenticated using (owner_id = auth.uid());
drop policy if exists cinema_ledger_owner_read on public.cinema_credit_ledger;
create policy cinema_ledger_owner_read on public.cinema_credit_ledger for select to authenticated using (owner_id = auth.uid());

-- No browser-facing policies are created for provider configs or plan entitlements.
