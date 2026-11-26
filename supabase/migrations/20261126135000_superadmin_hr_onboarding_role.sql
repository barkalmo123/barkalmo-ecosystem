insert into access_private.role_assignments(id,account_id,role_id,department_id,assigned_by,reason_hash,assigned_at)
select gen_random_uuid(),a.account_id,rh.id,null,'system:hr-onboarding-bootstrap',
 encode(sha256(convert_to('system:hr-onboarding-bootstrap:full-superadmin-hr-onboarding','UTF8')),'hex'),now()
from access_private.role_assignments a
join access_private.roles rs on rs.id=a.role_id and rs.role_key='super-admin'
join access_private.roles rh on rh.role_key='hr-manager'
join identity_private.accounts i on i.id=a.account_id and i.status='active'
where a.revoked_at is null
on conflict (account_id,role_id,(coalesce(department_id,''))) where revoked_at is null do nothing;