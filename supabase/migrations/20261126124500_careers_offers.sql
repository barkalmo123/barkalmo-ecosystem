create table if not exists careers_private.offers (
 id uuid primary key default gen_random_uuid(),
 application_id uuid not null references careers_private.applications(id) on delete restrict,
 salary_amount numeric(14,2) check(salary_amount is null or salary_amount>=0),
 currency text not null default 'KES' check(currency in ('KES','USD','EUR','GBP')),
 employment_type text,
 start_date date,
 expires_at timestamptz not null,
 candidate_message text check(candidate_message is null or length(candidate_message)<=2000),
 status text not null default 'sent' check(status in ('sent','accepted','declined','withdrawn','superseded')),
 responded_at timestamptz,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists careers_offers_application_idx on careers_private.offers(application_id,created_at desc);
create unique index if not exists careers_offers_one_active_sent_idx on careers_private.offers(application_id) where status='sent';
alter table careers_private.offers enable row level security;
alter table careers_private.offers force row level security;
revoke all on careers_private.offers from public,anon,authenticated;
grant select,insert,update on careers_private.offers to barkalmo_backend;
create policy careers_offers_backend_all on careers_private.offers for all to barkalmo_backend using(true) with check(true);