-- Superadmin-managed, explicitly approved Offline Company public references.
-- Content is stored in the central identity/security database, not the HR database.
create table if not exists identity_private.offline_company_public_references (
 reference_id uuid primary key,
 category text not null check (category in ('policy-summary','department-guide','operations-notice')),
 title text not null check (length(btrim(title)) between 1 and 120),
 summary text not null check (length(btrim(summary)) between 1 and 500),
 content text not null check (length(btrim(content)) between 1 and 4000),
 source_version bigint not null default 1 check (source_version > 0),
 publication_state text not null default 'draft' check (publication_state in ('draft','published','withdrawn')),
 offline_policy text not null default 'private' check (offline_policy in ('private','public-reference')),
 created_by text not null references identity_private.accounts(id) on delete restrict,
 updated_by text not null references identity_private.accounts(id) on delete restrict,
 published_by text references identity_private.accounts(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 published_at timestamptz,
 withdrawn_at timestamptz,
 check ((publication_state='published' and offline_policy='public-reference' and published_by is not null and published_at is not null) or publication_state<>'published'),
 check ((publication_state='withdrawn' and withdrawn_at is not null) or publication_state<>'withdrawn')
);
create index if not exists offline_company_public_refs_published_idx
 on identity_private.offline_company_public_references(category,updated_at desc)
 where publication_state='published' and offline_policy='public-reference';
alter table identity_private.offline_company_public_references enable row level security;
revoke all on identity_private.offline_company_public_references from public,anon,authenticated;
grant select,insert,update on identity_private.offline_company_public_references to barkalmo_backend;
create policy offline_company_public_refs_backend_all
 on identity_private.offline_company_public_references for all to barkalmo_backend
 using (true) with check (true);

insert into access_private.capability_catalog(capability_key,label,category,assignable) values
 ('offline-company:references:manage','Manage Offline Company public references','offline-company',false)
on conflict(capability_key) do update set label=excluded.label,category=excluded.category,assignable=excluded.assignable;

-- Force monotonically increasing revisions and prevent publication metadata from being forged by clients.
create or replace function identity_private.guard_offline_company_public_reference()
returns trigger language plpgsql security definer set search_path=pg_catalog
as $$
begin
 if tg_op='INSERT' then
   new.source_version := 1;
   new.created_at := coalesce(new.created_at,now());
   new.updated_at := new.created_at;
   if new.publication_state <> 'draft' or new.offline_policy <> 'private' then
     raise exception 'New offline references must begin as private drafts';
   end if;
 else
   if old.publication_state='withdrawn' then
     raise exception 'Withdrawn offline references are immutable';
   end if;
   new.source_version := old.source_version + 1;
   new.updated_at := now();
   if new.publication_state='published' and (old.publication_state<>'published' or old.offline_policy<>'public-reference') then
     new.published_at := now();
   end if;
   if new.publication_state='withdrawn' then new.withdrawn_at := now(); end if;
 end if;
 return new;
end;
$$;
drop trigger if exists offline_company_public_reference_guard on identity_private.offline_company_public_references;
create trigger offline_company_public_reference_guard
 before insert or update on identity_private.offline_company_public_references
 for each row execute function identity_private.guard_offline_company_public_reference();

-- Append-only audit record for publication lifecycle; content itself is not copied into audit metadata.
create table if not exists identity_private.offline_company_reference_events (
 event_id uuid primary key default gen_random_uuid(),
 reference_id uuid not null references identity_private.offline_company_public_references(reference_id) on delete restrict,
 actor_account_id text not null references identity_private.accounts(id) on delete restrict,
 action text not null check (action in ('created','updated','published','withdrawn')),
 source_version bigint not null check (source_version > 0),
 occurred_at timestamptz not null default now()
);
alter table identity_private.offline_company_reference_events enable row level security;
revoke all on identity_private.offline_company_reference_events from public,anon,authenticated;
grant select,insert on identity_private.offline_company_reference_events to barkalmo_backend;
create policy offline_company_reference_events_backend_all
 on identity_private.offline_company_reference_events for all to barkalmo_backend
 using (true) with check (true);
create or replace function identity_private.reject_offline_company_reference_event_mutation()
returns trigger language plpgsql security definer set search_path=pg_catalog
as $$ begin raise exception 'Offline Company reference events are append-only'; end; $$;
drop trigger if exists offline_company_reference_events_immutable on identity_private.offline_company_reference_events;
create trigger offline_company_reference_events_immutable
 before update or delete on identity_private.offline_company_reference_events
 for each row execute function identity_private.reject_offline_company_reference_event_mutation();