insert into access_private.capability_catalog(capability_key,label,category,assignable)
values ('commerce:checkout:create','Create customer checkout orders','commerce',true),
       ('commerce:orders:read','Read own customer orders','commerce',true)
on conflict(capability_key) do nothing;
insert into access_private.role_capabilities(role_id,capability_key)
select r.id,c.capability_key
from access_private.roles r
cross join (values ('commerce:checkout:create'),('commerce:orders:read')) as c(capability_key)
where r.role_key='customer'
on conflict do nothing;