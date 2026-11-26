-- 012: provision controlled, role-specific account types for the unified account portal.
-- This migration creates role definitions only. It does not assign any user a role.
insert into access_private.capability_catalog(capability_key,label,category,assignable) values
 ('hr:employee:self-service','Employee self-service workspace','hr',true),
 ('careers:candidate:workspace','Candidate workspace','careers',true),
 ('careers:recruitment:manage','Recruitment workspace','careers',true),
 ('academy:learner:workspace','Learner workspace','academy',true),
 ('academy:tutor:workspace','Tutor workspace','academy',true),
 ('lms:school:manage','LMS School administration','lms',true),
 ('commerce:merchant:workspace','Merchant workspace','commerce',true),
 ('commerce:customer:workspace','Customer workspace','commerce',true),
 ('cyber:operations:use','Hybrid Cyber operations workspace','cyber',true),
 ('code-studio:workspace:use','Code Studio workspace','code-studio',true),
 ('community:workspace:use','Community Hub workspace','community',true),
 ('partner:portal:read','Partner portal','partners',true)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;

insert into access_private.roles(role_key,name,description,scope,department_id,system_managed,created_by)
select v.role_key,v.name,v.description,v.scope,v.department_id,v.system_managed,v.created_by
from (values
 ('hr-manager','HR Manager','Manage approved employee records, workforce and HR operations.','global',null,true,'system:workspace-catalog-v1'),
 ('finance-manager','Finance Manager','Access finance operations within assigned finance permissions.','global',null,true,'system:workspace-catalog-v1'),
 ('employee','Employee','Access personal employee self-service and approved team collaboration.','global',null,true,'system:workspace-catalog-v1'),
 ('candidate','Candidate','Access personal Careers profile, applications and recruitment updates.','global',null,true,'system:workspace-catalog-v1'),
 ('recruiter','Recruiter','Manage authorized recruitment and candidate workflows.','global',null,true,'system:workspace-catalog-v1'),
 ('learner','Learner','Access enrolled Academy learning services.','global',null,true,'system:workspace-catalog-v1'),
 ('tutor','Tutor','Access assigned Academy teaching services.','global',null,true,'system:workspace-catalog-v1'),
 ('school-admin','School Administrator','Manage an authorized LMS School workspace.','global',null,true,'system:workspace-catalog-v1'),
 ('merchant','Merchant','Manage an approved business storefront and commerce operations.','global',null,true,'system:workspace-catalog-v1'),
 ('customer','Customer','Access customer profile, orders and purchases.','global',null,true,'system:workspace-catalog-v1'),
 ('cyber-operator','Cyber Operations','Access assigned Hybrid Cyber service operations.','global',null,true,'system:workspace-catalog-v1'),
 ('code-studio-user','Code Studio User','Access Code Studio projects and execution services.','global',null,true,'system:workspace-catalog-v1'),
 ('community-member','Community Member','Access approved Community Hub spaces.','global',null,true,'system:workspace-catalog-v1'),
 ('partner','Partner','Access approved Barkalmo partner services.','global',null,true,'system:workspace-catalog-v1')
) as v(role_key,name,description,scope,department_id,system_managed,created_by)
where not exists (select 1 from access_private.roles existing where existing.role_key=v.role_key);

insert into access_private.role_capabilities(role_id,capability_key)
select r.id,v.capability_key
from (values
 ('hr-manager','hr:employees:read'),('hr-manager','hr:employees:manage'),('hr-manager','hr:workforce:read'),('hr-manager','hr:workforce:manage'),('hr-manager','hr:vacancies:manage'),('hr-manager','hr:payroll:payment-status:read'),('hr-manager','team:collaboration:use'),
 ('finance-manager','finance:dashboard:read'),('finance-manager','finance:accounting:read'),('finance-manager','finance:budget:manage'),('finance-manager','finance:company:read'),('finance-manager','finance:reconcile'),('finance-manager','finance:supplier:manage'),
 ('employee','hr:employee:self-service'),('employee','team:collaboration:use'),
 ('candidate','careers:candidate:workspace'),
 ('recruiter','careers:recruitment:manage'),('recruiter','hr:vacancies:manage'),
 ('learner','academy:learner:workspace'),
 ('tutor','academy:tutor:workspace'),
 ('school-admin','lms:school:manage'),
 ('merchant','commerce:merchant:workspace'),
 ('customer','commerce:customer:workspace'),
 ('cyber-operator','cyber:operations:use'),
 ('code-studio-user','code-studio:workspace:use'),
 ('community-member','community:workspace:use'),
 ('partner','partner:portal:read')
) as v(role_key,capability_key)
join access_private.roles r on r.role_key=v.role_key
on conflict(role_id,capability_key) do nothing;

-- Only the existing root role receives authority to delegate these new capabilities.
insert into access_private.role_capabilities(role_id,capability_key)
select r.id,c.capability_key
from access_private.roles r
cross join access_private.capability_catalog c
where r.role_key='super-admin'
and c.capability_key in (
 'hr:employee:self-service','careers:candidate:workspace','careers:recruitment:manage',
 'academy:learner:workspace','academy:tutor:workspace','lms:school:manage',
 'commerce:merchant:workspace','commerce:customer:workspace','cyber:operations:use',
 'code-studio:workspace:use','community:workspace:use','partner:portal:read'
)
on conflict(role_id,capability_key) do nothing;
