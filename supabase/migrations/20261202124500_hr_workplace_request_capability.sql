insert into access_private.capability_catalog(capability_key,label,category,assignable) values
 ('hr:workplace-requests:review','Review employee workplace requests','hr',true)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;
