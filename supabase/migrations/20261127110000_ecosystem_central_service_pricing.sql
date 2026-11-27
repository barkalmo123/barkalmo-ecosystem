create schema if not exists billing_private;
create table if not exists billing_private.service_pricing (
 service_key text primary key check (service_key ~ '^[a-z][a-z0-9_.-]{2,100}$'),
 product_area text not null check (length(trim(product_area)) between 2 and 80),
 service_name text not null check (length(trim(service_name)) between 2 and 160),
 description text not null default '' check (length(description)<=1000),
 pricing_mode text not null default 'unset' check (pricing_mode in ('unset','free','fixed','quote_required','usage_based','rule_based')),
 amount numeric(14,2) null check (amount is null or amount>=0),
 currency char(3) not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
 billing_unit text null check (billing_unit is null or length(billing_unit)<=80),
 active boolean not null default true,
 version integer not null default 1 check (version>0),
 updated_by_account_id text null,
 updated_at timestamptz not null default now(),
 check ((pricing_mode='fixed' and amount is not null) or (pricing_mode<>'fixed' and amount is null))
);
create table if not exists billing_private.service_pricing_audit (
 id uuid primary key default gen_random_uuid(),
 service_key text not null references billing_private.service_pricing(service_key) on delete restrict,
 actor_account_id text not null,
 before_state jsonb,
 after_state jsonb not null check(jsonb_typeof(after_state)='object'),
 reason text not null check(length(trim(reason)) between 3 and 500),
 created_at timestamptz not null default now()
);
create index if not exists service_pricing_area_idx on billing_private.service_pricing(product_area,active,service_name);
create index if not exists service_pricing_audit_service_idx on billing_private.service_pricing_audit(service_key,created_at desc);
alter table billing_private.service_pricing enable row level security;
alter table billing_private.service_pricing force row level security;
alter table billing_private.service_pricing_audit enable row level security;
alter table billing_private.service_pricing_audit force row level security;
revoke all on billing_private.service_pricing from anon,authenticated;
revoke all on billing_private.service_pricing_audit from anon,authenticated;
insert into billing_private.service_pricing(service_key,product_area,service_name,description,pricing_mode,amount)
values
('academy.course','Academy','Course enrolment','Administrator-managed fee for each Academy course or course tier.','unset',null),
('academy.activation','Academy','Learner activation','One learner activation fee, configured by Academy administration.','unset',null),
('professional.data-analysis','Professional Services','Data analysis services','Administrator-managed fee or quote for data analysis engagements.','unset',null),
('professional.digital-marketing','Professional Services','Digital marketing services','Administrator-managed fee or quote for digital marketing engagements.','unset',null),
('professional.ict-training','Professional Services','Professional ICT training','Administrator-managed training service fee.','unset',null),
('professional.website-development','Professional Services','Website development','Administrator-managed fee or quote for website development.','unset',null),
('professional.software-development','Professional Services','Software development','Administrator-managed fee or quote for software development.','unset',null),
('professional.office-training','Professional Services','MS Office training','Administrator-managed training service fee.','unset',null),
('professional.ai-ml','Professional Services','AI and ML solutions','Administrator-managed fee or quote for AI and ML engagements.','unset',null),
('cybersecurity.assessment','Hybrid Cyber','Cybersecurity assessment','Administrator-managed cybersecurity assessment fee.','unset',null),
('cybersecurity.support','Hybrid Cyber','Cybersecurity support','Administrator-managed cybersecurity support fee.','unset',null),
('cybersecurity.training','Hybrid Cyber','Cybersecurity training','Administrator-managed cybersecurity training fee.','unset',null),
('builder.website-plan','Web Builder','Website builder plans','Administrator-managed plan price.','unset',null),
('builder.custom-domain','Web Builder','Custom domain setup','Administrator-managed domain setup or renewal fee.','unset',null),
('code-studio.cloud-runtime','Code Studio','Cloud runtime usage','Administrator-managed cloud execution pricing.','unset',null),
('background-remover.use','Creative Tools','Image background remover','Administrator-controlled free or paid usage setting.','unset',null),
('ride.booking-base','Book a Ride','Ride booking base fare','Administrator-managed base fare for Barkalmo ride bookings.','unset',null),
('ride.per-kilometre','Book a Ride','Ride distance rate','Administrator-managed per-kilometre rate.','unset',null),
('ride.waiting-minute','Book a Ride','Ride waiting rate','Administrator-managed per-minute waiting rate.','unset',null),
('eshop.store-plan','E-commerce','Merchant store plans','Barkalmo platform fee, separate from merchant product prices.','unset',null),
('eshop.platform-commission','E-commerce','Marketplace platform commission','Administrator-managed platform commission; merchant product pricing remains merchant-controlled.','unset',null),
('eshop.listing-fee','E-commerce','Product listing fee','Administrator-managed platform listing fee, if applicable.','unset',null),
('careers.featured-vacancy','Careers','Featured vacancy listing','Administrator-managed optional vacancy promotion fee.','unset',null),
('community.premium-tools','Community','Community premium tools','Administrator-managed optional paid community features.','unset',null)
on conflict(service_key) do nothing;