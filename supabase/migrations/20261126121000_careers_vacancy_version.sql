alter table careers_private.vacancies add column if not exists version integer not null default 1 check(version>0);
