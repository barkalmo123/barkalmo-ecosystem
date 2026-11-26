insert into access_private.capability_catalog(capability_key,label,category,assignable)
values
 ('hr:onboarding:read','Read employee onboarding cases','hr',true),
 ('hr:onboarding:receive','Route and receive accepted Careers hires','hr',true),
 ('hr:onboarding:manage','Approve hires and manage onboarding tasks','hr',true),
 ('hr:onboarding:documents:manage','Manage private onboarding documents','hr',true),
 ('hr:onboarding:equipment:manage','Allocate and return onboarding equipment','hr',true),
 ('hr:onboarding:account:activate','Issue employee role activation invitations','hr',true)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;
insert into access_private.role_capabilities(role_id,capability_key)
select r.id,c.capability_key
from access_private.roles r
cross join access_private.capability_catalog c
where r.role_key in ('hr-manager','super-admin')
and c.capability_key in (
 'hr:onboarding:read','hr:onboarding:receive','hr:onboarding:manage',
 'hr:onboarding:documents:manage','hr:onboarding:equipment:manage','hr:onboarding:account:activate'
)
on conflict(role_id,capability_key) do nothing;