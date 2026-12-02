insert into access_private.capability_catalog(capability_key,label,category,assignable) values
 ('finance:reimbursements:read','View employee reimbursement register','finance',true),
 ('finance:reimbursements:manage','Prepare reimbursements and submit payment references','finance',true)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;
