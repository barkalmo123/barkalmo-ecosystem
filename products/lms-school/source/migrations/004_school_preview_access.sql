-- Time-limited, read-only LMS preview sessions for pending institutions.
create table if not exists public.school_preview_sessions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  enabled_by uuid not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);
create index if not exists school_preview_sessions_school_idx
  on public.school_preview_sessions(school_id, created_at desc);
create index if not exists school_preview_sessions_expiry_idx
  on public.school_preview_sessions(expires_at) where revoked_at is null;

create table if not exists public.school_preview_credentials (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.school_preview_sessions(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  role text not null check (role in ('school_admin','principal','teacher','bursar','registrar','learner','parent','auditor')),
  username text not null unique,
  password_hash text not null check (password_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  unique(session_id, role)
);
create index if not exists school_preview_credentials_school_idx
  on public.school_preview_credentials(school_id, username);

alter table public.school_preview_sessions enable row level security;
alter table public.school_preview_credentials enable row level security;
revoke all on public.school_preview_sessions from anon, authenticated;
revoke all on public.school_preview_credentials from anon, authenticated;
grant all on public.school_preview_sessions to service_role;
grant all on public.school_preview_credentials to service_role;
