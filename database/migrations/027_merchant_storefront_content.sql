alter table commerce.storefronts
 add column if not exists content jsonb not null default '{}'::jsonb;

do $$
begin
 if not exists(
  select 1 from pg_constraint
  where conrelid='commerce.storefronts'::regclass
    and conname='storefront_content_object'
 ) then
  alter table commerce.storefronts
   add constraint storefront_content_object
   check(jsonb_typeof(content)='object');
 end if;
end $$;