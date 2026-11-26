create schema if not exists professional_services_private;
create table if not exists professional_services_private.service_catalogue (
 service_key text primary key check(service_key ~ '^[a-z][a-z0-9-]{2,60}$'),
 name text not null check(length(name) between 2 and 120),
 category text not null check(length(category) between 2 and 60),
 description text not null default '' check(length(description)<=1600),
 delivery_modes text[] not null default array['remote']::text[] check(cardinality(delivery_modes)>0 and delivery_modes <@ array['remote','onsite']::text[]),
 estimated_turnaround text not null default 'To be confirmed',
 active boolean not null default true, sort_order integer not null default 100,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists professional_services_private.service_requests (
 id uuid primary key default gen_random_uuid(),
 reference text not null unique default ('PS-'||to_char(now(),'YYMMDD')||'-'||upper(substr(encode(gen_random_bytes(5),'hex'),1,8))),
 customer_account_id text not null references identity_private.accounts(id) on delete restrict,
 service_key text not null references professional_services_private.service_catalogue(service_key) on delete restrict,
 title text not null check(length(title) between 5 and 140),
 brief text not null check(length(brief) between 20 and 1200),
 scope_details text not null default '' check(length(scope_details)<=6000),
 delivery_mode text not null check(delivery_mode in ('remote','onsite')),
 preferred_deadline date,
 budget_band text check(budget_band is null or budget_band in ('under-5k','5k-15k','15k-50k','50k-150k','150k-plus','discuss')),
 contact_phone text check(contact_phone is null or length(contact_phone) between 7 and 30),
 status text not null default 'received' check(status in ('received','reviewing','awaiting_client','proposal_sent','approved','in_progress','review','completed','cancelled')),
 assigned_operator_id text,
 quoted_amount numeric(12,2) check(quoted_amount is null or quoted_amount>=0),
 quote_currency text not null default 'KES' check(quote_currency ~ '^[A-Z]{3}$'),
 version integer not null default 1 check(version>0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists professional_service_customer_idx on professional_services_private.service_requests(customer_account_id,created_at desc);
create index if not exists professional_service_queue_idx on professional_services_private.service_requests(status,created_at asc);
create table if not exists professional_services_private.service_request_events (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references professional_services_private.service_requests(id) on delete restrict,
 actor_account_id text, event_type text not null check(event_type in ('request_created','status_changed','quote_updated','assignment_updated','note_added')),
 from_status text,to_status text,note text check(note is null or length(note)<=2000),
 created_at timestamptz not null default now()
);
create index if not exists professional_service_events_idx on professional_services_private.service_request_events(request_id,created_at asc);
insert into professional_services_private.service_catalogue(service_key,name,category,description,delivery_modes,estimated_turnaround,sort_order) values
('data-analytics','Data Analytics & Statistical Consulting','Data & Analytics','Data cleaning, statistical analysis and modelling using R, Python, Stata or SPSS; dashboards, machine learning, research support and reporting.',array['remote','onsite'],'Scoped after reviewing the dataset',10),
('digital-marketing','Digital Marketing & Growth','Marketing','SEO, social media strategy, content planning, campaign setup, performance analytics and digital growth support.',array['remote','onsite'],'Scoped after reviewing objectives',20),
('professional-ict','Professional ICT & Technical Support','ICT','Technical consultancy, computer and software support, productivity systems, workflow automation and digital transformation.',array['remote','onsite'],'By appointment or scoped project',30),
('web-development','Website Design & Development','Development','Business websites, landing pages, web applications, integrations, accessibility and ongoing website support.',array['remote','onsite'],'Scoped after requirements review',40),
('software-development','Software & Automation Development','Development','Custom software, API integrations, workflow automation, database-backed applications and technical maintenance.',array['remote','onsite'],'Scoped after requirements review',50),
('productivity-training','MS Office & Digital Productivity Training','Training','Practical Microsoft Office, Excel, Word, PowerPoint, reporting and workplace digital skills training.',array['remote','onsite'],'Scheduled by cohort or appointment',60),
('ai-automation','AI & Machine Learning Solutions','AI & Innovation','Responsible AI adoption, machine learning prototypes, predictive analytics and business process automation.',array['remote','onsite'],'Scoped after discovery',70)
on conflict(service_key) do update set name=excluded.name,category=excluded.category,description=excluded.description,delivery_modes=excluded.delivery_modes,estimated_turnaround=excluded.estimated_turnaround,sort_order=excluded.sort_order,updated_at=now();
alter table professional_services_private.service_catalogue enable row level security;
alter table professional_services_private.service_catalogue force row level security;
alter table professional_services_private.service_requests enable row level security;
alter table professional_services_private.service_requests force row level security;
alter table professional_services_private.service_request_events enable row level security;
alter table professional_services_private.service_request_events force row level security;
revoke all on schema professional_services_private from public,anon,authenticated;
revoke all on all tables in schema professional_services_private from public,anon,authenticated;
grant usage on schema professional_services_private to barkalmo_backend;
grant select,insert,update on professional_services_private.service_catalogue to barkalmo_backend;
grant select,insert,update on professional_services_private.service_requests to barkalmo_backend;
grant select,insert on professional_services_private.service_request_events to barkalmo_backend;
drop policy if exists professional_services_catalogue_backend on professional_services_private.service_catalogue;
create policy professional_services_catalogue_backend on professional_services_private.service_catalogue for all to barkalmo_backend using(true) with check(true);
drop policy if exists professional_services_requests_backend on professional_services_private.service_requests;
create policy professional_services_requests_backend on professional_services_private.service_requests for all to barkalmo_backend using(true) with check(true);
drop policy if exists professional_services_events_backend on professional_services_private.service_request_events;
create policy professional_services_events_backend on professional_services_private.service_request_events for all to barkalmo_backend using(true) with check(true);
comment on schema professional_services_private is 'Private account-scoped client service intake and delivery workflow for Barkalmo professional services.';
