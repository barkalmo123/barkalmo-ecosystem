-- Company-owned HR payroll policy and private employee document capabilities.
-- Existing super-admin capability sync grants these new catalogue entries to the
-- system-managed super-admin role. This file is committed only; do not apply
-- until the user explicitly authorizes the production database migration.
insert into access_private.capability_catalog(capability_key,label,category,assignable) values
 ('hr:payroll:rules:manage','Create and manage company payroll rules','hr',true),
 ('hr:payroll:rules:approve','Independently approve company payroll rules','hr',true),
 ('hr:documents:manage','Upload and manage private employee documents','hr',true),
 ('hr:documents:read','Read scoped private employee documents','hr',true),
 ('hr:documents:self:upload','Upload own private employee documents','hr',true),
 ('hr:documents:self:read','Read own private employee documents','hr',true)
on conflict(capability_key) do update
set label=excluded.label,category=excluded.category,assignable=excluded.assignable;
