-- Customer wishlist and verified-purchase product reviews.
-- Applied to the Barkalmo Ecosystem Supabase project as migration
-- customer_wishlist_verified_product_reviews.

create table if not exists commerce.customer_wishlist_items (
  wishlist_item_id text primary key,
  account_id text not null,
  tenant_id text not null,
  product_id text not null,
  created_at timestamptz not null default now(),
  constraint customer_wishlist_items_product_fk
    foreign key (tenant_id, product_id)
    references commerce.products (tenant_id, product_id) on delete cascade,
  constraint customer_wishlist_items_account_product_key
    unique (account_id, tenant_id, product_id)
);

create index if not exists customer_wishlist_items_account_created_idx
  on commerce.customer_wishlist_items (account_id, created_at desc);

create table if not exists commerce.product_reviews (
  review_id text primary key,
  tenant_id text not null,
  product_id text not null,
  customer_account_id text not null,
  order_id text not null,
  rating smallint not null check (rating between 1 and 5),
  title text not null check (char_length(title) between 2 and 120),
  body text not null check (char_length(body) between 10 and 3000),
  status text not null default 'pending'
    check (status in ('pending','published','rejected','hidden')),
  merchant_response text,
  merchant_responded_at timestamptz,
  moderated_by text,
  moderated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_reviews_product_fk
    foreign key (tenant_id, product_id)
    references commerce.products (tenant_id, product_id) on delete cascade,
  constraint product_reviews_customer_product_key
    unique (tenant_id, product_id, customer_account_id)
);

create index if not exists product_reviews_public_product_idx
  on commerce.product_reviews (tenant_id, product_id, created_at desc)
  where status = 'published';

create index if not exists product_reviews_customer_idx
  on commerce.product_reviews (customer_account_id, created_at desc);

create index if not exists product_reviews_moderation_idx
  on commerce.product_reviews (tenant_id, status, created_at)
  where status in ('pending','published');

create or replace function commerce.enforce_verified_product_review()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, commerce
as $$
begin
  if tg_op = 'UPDATE' then
    if new.tenant_id <> old.tenant_id
      or new.product_id <> old.product_id
      or new.customer_account_id <> old.customer_account_id
      or new.order_id <> old.order_id then
      raise exception 'REVIEW_PURCHASE_IDENTITY_IMMUTABLE' using errcode = '23514';
    end if;
  end if;

  if not exists (
    select 1
      from commerce.orders o
      join commerce.order_items oi
        on oi.tenant_id = o.tenant_id and oi.order_id = o.order_id
     where o.tenant_id = new.tenant_id
       and o.order_id = new.order_id
       and o.customer_account_id = new.customer_account_id
       and oi.product_id = new.product_id
       and o.payment_status in ('paid','partially-refunded')
       and o.fulfilment_status not in ('cancelled')
  ) then
    raise exception 'VERIFIED_PURCHASE_REQUIRED' using errcode = '23514';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists product_reviews_verified_purchase_guard on commerce.product_reviews;
create trigger product_reviews_verified_purchase_guard
  before insert or update on commerce.product_reviews
  for each row execute function commerce.enforce_verified_product_review();

alter table commerce.customer_wishlist_items enable row level security;
alter table commerce.product_reviews enable row level security;
alter table commerce.customer_wishlist_items force row level security;
alter table commerce.product_reviews force row level security;

revoke all on commerce.customer_wishlist_items from public, anon, authenticated;
revoke all on commerce.product_reviews from public, anon, authenticated;
grant all on commerce.customer_wishlist_items to service_role;
grant all on commerce.product_reviews to service_role;

comment on table commerce.customer_wishlist_items is
  'Private customer wishlist items. Access only through authenticated Ecosystem backend APIs.';
comment on table commerce.product_reviews is
  'Customer product reviews. Insert/update is guarded by a paid verified purchase and backend moderation.';
