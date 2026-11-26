-- Expand Academy with the full known Barkalmo training catalogue.
-- Unknown fees, course levels, durations and facilitators remain explicitly unset; these are not free courses.
alter table academy_private.courses alter column price_amount drop not null;
alter table academy_private.courses alter column level drop not null;
alter table academy_private.courses alter column duration_weeks drop not null;
alter table academy_private.courses drop constraint if exists courses_level_check;
alter table academy_private.courses add constraint courses_level_check
 check (level is null or level in ('beginner','intermediate','expert'));

alter table academy_private.courses
 add column if not exists pricing_status text not null default 'quote_required'
   check (pricing_status in ('fixed','quote_required')),
 add column if not exists delivery_modes text[] not null default array['online','hybrid']::text[],
 add column if not exists enrollment_open boolean not null default false;

update academy_private.courses
set pricing_status='fixed', enrollment_open=false
where price_amount is not null;

insert into academy_private.courses
 (course_key,title,category,level,description,tutor_name,price_amount,currency,duration_weeks,published,sort_order,pricing_status,delivery_modes,enrollment_open)
values
 ('microsoft-office-suite','Microsoft Office Suite','Productivity',null,'Practical Microsoft Office productivity training. Course levels, detailed syllabus and fees are to be configured by the Academy team.',null,null,'KES',null,true,40,'quote_required',array['online','hybrid'],false),
 ('data-analysis-r','Data Analysis with R','Data Analysis',null,'Data analysis training using R, from data preparation and statistical analysis to reporting and visualization. Level, syllabus and fees require Academy configuration.',null,null,'KES',null,true,50,'quote_required',array['online','hybrid'],false),
 ('data-analysis-python','Data Analysis with Python','Data Analysis',null,'Data analysis training using Python, including data preparation, analysis and visualization. Level, syllabus and fees require Academy configuration.',null,null,'KES',null,true,60,'quote_required',array['online','hybrid'],false),
 ('data-analysis-stata','Data Analysis with Stata','Data Analysis',null,'Applied statistical data analysis using Stata. Level, syllabus and fees require Academy configuration.',null,null,'KES',null,true,70,'quote_required',array['online','hybrid'],false),
 ('data-analysis-spss','Data Analysis with SPSS','Data Analysis',null,'Applied statistical data analysis using SPSS. Level, syllabus and fees require Academy configuration.',null,null,'KES',null,true,80,'quote_required',array['online','hybrid'],false),
 ('machine-learning-r','Machine Learning with R','Machine Learning',null,'Machine learning concepts and practical modelling using R. Level, syllabus and fees require Academy configuration.',null,null,'KES',null,true,90,'quote_required',array['online','hybrid'],false),
 ('machine-learning-python','Machine Learning with Python','Machine Learning',null,'Machine learning concepts and practical modelling using Python. Level, syllabus and fees require Academy configuration.',null,null,'KES',null,true,100,'quote_required',array['online','hybrid'],false),
 ('ai-innovation','AI and Innovation','AI & Innovation',null,'Applied artificial intelligence and innovation training. Detailed syllabus, prerequisites and fees require Academy configuration.',null,null,'KES',null,true,110,'quote_required',array['online','hybrid'],false),
 ('web-page-creation','Web Page Creation and Development','Web Development',null,'Practical web page creation and development training. Detailed syllabus, prerequisites and fees require Academy configuration.',null,null,'KES',null,true,120,'quote_required',array['online','hybrid'],false),
 ('professional-ict-skills','Professional ICT Skills','Professional ICT',null,'Professional information and communication technology skills development. Detailed syllabus and fees require Academy configuration.',null,null,'KES',null,true,130,'quote_required',array['online','hybrid'],false)
on conflict(course_key) do update
set title=excluded.title,category=excluded.category,description=excluded.description,
    duration_weeks=null,published=true,pricing_status='quote_required',delivery_modes=excluded.delivery_modes,
    enrollment_open=false,updated_at=now();
