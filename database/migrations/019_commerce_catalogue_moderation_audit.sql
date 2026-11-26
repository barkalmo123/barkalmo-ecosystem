create table if not exists commerce.catalogue_moderation_audit (
 audit_id text primary key,
 actor_account_id text not null,
 target_type text not null check (target_type in ('storefront','product')),
 target_id text not null,
 action text not null check (action in ('published','suspended','returned-for-edit')),
 reason text not null check (char_length(reason) between 12 and 500),
 before_state jsonb not null,
 after_state jsonb not null,
 occurred_at timestamptz not null default now()
);
create index if not exists catalogue_moderation_audit_target_time_idx on commerce.catalogue_moderation_audit(target_type,target_id,occurred_at desc);
alter table commerce.catalogue_moderation_audit enable row level security;
alter table commerce.catalogue_moderation_audit force row level security;
revoke all on commerce.catalogue_moderation_audit from anon,authenticated;
grant select,insert on commerce.catalogue_moderation_audit to service_role;