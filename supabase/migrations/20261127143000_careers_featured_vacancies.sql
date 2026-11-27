alter table careers_private.vacancies
 add column if not exists is_featured boolean not null default false,
 add column if not exists featured_until timestamptz null,
 add column if not exists featured_by_account_id text null,
 add column if not exists featured_updated_at timestamptz null;
create index if not exists careers_vacancies_featured_public_idx
 on careers_private.vacancies(is_featured desc,featured_until desc,created_at desc)
 where status='published';
create table if not exists careers_private.vacancy_feature_events (
 id uuid primary key default gen_random_uuid(),
 vacancy_id uuid not null references careers_private.vacancies(id) on delete restrict,
 actor_account_id text not null,
 action text not null check(action in ('feature','unfeature')),
 pricing_mode text not null check(pricing_mode in ('unset','free','fixed','quote_required','usage_based','rule_based')),
 amount numeric(14,2),
 currency char(3) not null default 'KES',
 reason text not null check(length(trim(reason)) between 3 and 500),
 created_at timestamptz not null default now()
);
create index if not exists careers_vacancy_feature_events_idx
 on careers_private.vacancy_feature_events(vacancy_id,created_at desc);
alter table careers_private.vacancy_feature_events enable row level security;
alter table careers_private.vacancy_feature_events force row level security;
revoke all on careers_private.vacancy_feature_events from anon,authenticated;
