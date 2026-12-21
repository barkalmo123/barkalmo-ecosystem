-- Register granular Barkalmo Connect workspace authority in the central
-- Ecosystem access catalogue. Root Superadmins receive the complete set;
-- delegated roles can receive only capabilities explicitly granted by an
-- administrator who already holds the relevant authority.
insert into access_private.capability_catalog(capability_key,label,category,assignable) values
 ('connect:workspace:read','Barkalmo Connect workspace overview','connect',true),
 ('connect:workspace:manage','Manage Barkalmo Connect workspace settings','connect',true),
 ('connect:accounts:manage','Manage Connect account profiles and lifecycle','connect',true),
 ('connect:content:moderate','Review Connect reports and moderate content','connect',true),
 ('connect:communities:manage','Manage Connect communities and ownership','connect',true),
 ('connect:pages:manage','Manage Connect Pages and ownership','connect',true),
 ('connect:authorities:manage','Manage delegated Connect authorities','connect',true),
 ('connect:security:manage','Manage Connect security and trust controls','connect',true),
 ('connect:analytics:read','Read Connect operational analytics','connect',true)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;
insert into access_private.role_capabilities(role_id,capability_key)
select r.id,c.capability_key
from access_private.roles r
cross join access_private.capability_catalog c
where r.role_key='super-admin'
 and c.capability_key like 'connect:%'
on conflict do nothing;