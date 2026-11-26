insert into access_private.capability_catalog(capability_key,label,category,assignable)
values('commerce:merchant:manage','Merchant storefront and catalogue management','commerce',true)
on conflict (capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;
insert into access_private.role_capabilities(role_id,capability_key)
select r.id,'commerce:merchant:manage' from access_private.roles r where r.role_key='merchant'
on conflict do nothing;