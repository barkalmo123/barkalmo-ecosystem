insert into access_private.capability_catalog(capability_key,label,category,assignable) values
 ('hr:service-payments:self:read','View own customer service payments','hr',true),
 ('hr:service-payments:department:read','View department customer service payments','hr',true)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;
