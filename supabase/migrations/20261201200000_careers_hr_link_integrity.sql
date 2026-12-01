alter table careers_private.vacancies
 add constraint careers_vacancies_hr_link_pair_check
 check ((position_id is null and department_id is null and workforce_requisition_key is null)
     or (position_id is not null and department_id is not null and workforce_requisition_key is not null));
create unique index if not exists careers_vacancies_one_active_per_hr_position_uq
 on careers_private.vacancies(position_id)
 where position_id is not null and status in ('draft','published');
comment on index careers_private.careers_vacancies_one_active_per_hr_position_uq is 'Prevents duplicate active vacancy drafts or published vacancies for the same HR position.';