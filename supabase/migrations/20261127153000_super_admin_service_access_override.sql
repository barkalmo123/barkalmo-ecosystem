-- Register the platform-level protected-service override and grant it only
-- through the protected global super-admin role's catalogue sync.
insert into access_private.capability_catalog(capability_key,label,category,assignable)
values('admin:service-access:override','Override paid service preview and delivery restrictions','service-access',false)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;

insert into audit_private.audit_events(
  producer_id,product_id,idempotency_key,event_type,category,severity,
  actor_ref,target_ref,summary,metadata,occurred_at
)
values(
  'admin-control-plane','admin',gen_random_uuid()::text,
  'access.super_admin.service_access_override_granted','access','critical',
  null,null,'Registered protected-service override for the global super-admin role',
  jsonb_build_object('capability_key','admin:service-access:override','role_key','super-admin'),now()
);
