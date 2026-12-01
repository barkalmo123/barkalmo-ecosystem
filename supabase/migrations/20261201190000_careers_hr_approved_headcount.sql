alter table careers_private.vacancies
 add column if not exists approved_headcount integer not null default 1;
alter table careers_private.vacancies
 add constraint careers_vacancies_approved_headcount_positive check (approved_headcount > 0);
comment on column careers_private.vacancies.approved_headcount is 'Number of approved seats from the linked HR workforce position.';