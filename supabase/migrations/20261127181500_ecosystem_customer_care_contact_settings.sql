create table if not exists support_private.settings(
 singleton boolean primary key default true check(singleton),
 support_email text not null default 'cyber@barkalmo.co.ke',
 support_phone text,
 support_whatsapp text,
 updated_by uuid,
 updated_at timestamptz not null default now()
);
insert into support_private.settings(singleton,support_email) values(true,'cyber@barkalmo.co.ke') on conflict(singleton) do nothing;
alter table support_private.settings enable row level security;
alter table support_private.settings force row level security;
revoke all on support_private.settings from public,anon,authenticated;
grant select,insert,update on support_private.settings to barkalmo_backend;
drop policy if exists support_backend_settings on support_private.settings;
create policy support_backend_settings on support_private.settings for all to barkalmo_backend using(true) with check(true);