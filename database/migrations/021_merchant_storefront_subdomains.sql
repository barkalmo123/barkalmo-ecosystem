alter table commerce.storefronts add column if not exists subdomain text;
create unique index if not exists storefronts_subdomain_unique
 on commerce.storefronts(lower(subdomain))
 where subdomain is not null and length(trim(subdomain))>0;
create index if not exists storefronts_subdomain_lookup_idx on commerce.storefronts(lower(subdomain)) where status='published';