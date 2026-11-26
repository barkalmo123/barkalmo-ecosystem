insert into access_private.capability_catalog(capability_key,label,category,assignable)
values('commerce:merchant:apply','Apply to become a merchant','commerce',true)
on conflict(capability_key) do nothing;
insert into access_private.role_capabilities(role_id,capability_key)
select r.id,'commerce:merchant:apply'
from access_private.roles r
where r.role_key='customer'
on conflict do nothing;