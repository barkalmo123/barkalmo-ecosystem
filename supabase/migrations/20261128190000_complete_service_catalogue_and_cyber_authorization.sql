-- Complete the catalogue entries for roadmap services and require written authority for cybersecurity work.
alter table professional_services_private.service_requests
  add column if not exists authorization_confirmed_at timestamptz,
  add column if not exists authorization_reference text;

alter table professional_services_private.service_requests
  drop constraint if exists professional_services_authorization_reference_length;
alter table professional_services_private.service_requests
  add constraint professional_services_authorization_reference_length
  check (authorization_reference is null or length(authorization_reference) between 4 and 180);

insert into professional_services_private.service_catalogue
(service_key,name,category,description,delivery_modes,estimated_turnaround,sort_order)
values
('cybersecurity','Cybersecurity & Authorized Security Review','Cybersecurity','Security awareness, defensive configuration reviews and approved security assessments. Work requires written authorization and a defined asset list before any testing.',array['remote','onsite'],'Scope and written authorization review required',5),
('data-analysis-classroom','Data Analysis Classroom Training','Training','Practical guided learning in R and statistics, Python analytics, Stata and SPSS, data visualization and responsible machine learning. This is an enquiry route, not automatic course enrolment.',array['remote','onsite'],'Cohort schedule confirmed after enquiry',15),
('investor-platform','Investor Platform Information Enquiry','Business information','Request information about the planned investor information platform. This enquiry does not create an investment offer, collect funds, provide investment advice or promise returns.',array['remote'],'Information response after governance review',25),
('professional-ict','Professional & ICT Services','ICT','ICT support, technical consultancy, productivity systems, workflow automation and digital transformation.',array['remote','onsite'],'By appointment or scoped project',30),
('digital-marketing','Digital Marketing & Growth','Marketing','SEO, social media strategy, content planning, campaign setup, performance analytics and digital growth support.',array['remote','onsite'],'Scoped after objectives review',35),
('web-development','Website Design & Development','Development','Business websites, landing pages, web applications, integrations, accessibility and ongoing website support.',array['remote','onsite'],'Scoped after requirements review',40),
('software-development','Software & Automation Development','Development','Custom software, API integrations, workflow automation, database-backed applications and technical maintenance.',array['remote','onsite'],'Scoped after requirements review',50)
on conflict(service_key) do update set
 name=excluded.name,category=excluded.category,description=excluded.description,
 delivery_modes=excluded.delivery_modes,estimated_turnaround=excluded.estimated_turnaround,
 sort_order=excluded.sort_order,active=true,updated_at=now();

comment on column professional_services_private.service_requests.authorization_confirmed_at
 is 'Timestamp at which a customer confirmed written authorization for a cybersecurity request.';
comment on column professional_services_private.service_requests.authorization_reference
 is 'Customer-supplied authorization reference; must not contain credentials or sensitive access material.';
