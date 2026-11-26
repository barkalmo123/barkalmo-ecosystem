-- Barkalmo AI remains independent; this only provisions Ecosystem permissions for its API integration.
insert into access_private.capability_catalog(capability_key,label,category,assignable)
values('ai:assistant:use','Use Barkalmo AI assistant','ai',true)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;
insert into access_private.role_capabilities(role_id,capability_key)
select r.id,'ai:assistant:use' from access_private.roles r
where r.role_key in ('customer','super-admin','code-studio-user','candidate','recruiter','community-member','employee','finance-manager','hr-manager')
on conflict(role_id,capability_key) do nothing;
