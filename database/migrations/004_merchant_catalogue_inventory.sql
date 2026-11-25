-- Merchant catalogue, inventory, customer and fulfilment foundation.
-- PROPOSAL ONLY: NOT APPLIED. Requires migration 003_merchant_commerce_foundation.sql first.
begin;

create table if not exists commerce.product_categories (
  category_id text primary key,
  tenant_id text not null references commerce.merchant_tenants(tenant_id),
  name text not null check (char_length(name) between 2 and 100),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  parent_category_id text,
  status text not null default 'active' check (status in ('active','hidden','archived')),
  created_at timestamptz not null default now(),
  unique (tenant_id, category_id),
  unique (tenant_id, slug),
  foreign key (tenant_id, parent_category_id) references commerce.product_categories(tenant_id, category_id)
);
create index if not exists product_categories_tenant_idx on commerce.product_categories(tenant_id,status);

create table if not exists commerce.product_tags (
  tag_id text primary key,
  tenant_id text not null references commerce.merchant_tenants(tenant_id),
  name text not null check (char_length(name) between 1 and 60),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  unique (tenant_id,tag_id),
  unique (tenant_id,slug)
);

create table if not exists commerce.products (
  product_id text primary key,
  tenant_id text not null references commerce.merchant_tenants(tenant_id),
  storefront_id text not null,
  category_id text,
  name text not null check (char_length(name) between 2 and 180),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '',
  sku text,
  currency char(3) not null,
  base_price_minor bigint not null check (base_price_minor >= 0),
  compare_at_price_minor bigint check (compare_at_price_minor is null or compare_at_price_minor >= 0),
  status text not null default 'draft' check (status in ('draft','review','published','archived','suspended')),
  seo jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id,product_id),
  unique (tenant_id,storefront_id,slug),
  foreign key (tenant_id,storefront_id) references commerce.storefronts(tenant_id,storefront_id),
  foreign key (tenant_id,category_id) references commerce.product_categories(tenant_id,category_id)
);
create index if not exists products_public_discovery_idx on commerce.products(storefront_id,status,category_id);
create index if not exists products_tenant_updated_idx on commerce.products(tenant_id,updated_at desc);

create table if not exists commerce.product_tag_assignments (
  tenant_id text not null,
  product_id text not null,
  tag_id text not null,
  primary key (tenant_id,product_id,tag_id),
  foreign key (tenant_id,product_id) references commerce.products(tenant_id,product_id) on delete cascade,
  foreign key (tenant_id,tag_id) references commerce.product_tags(tenant_id,tag_id) on delete cascade
);

create table if not exists commerce.product_variants (
  variant_id text primary key,
  tenant_id text not null,
  product_id text not null,
  sku text not null,
  option_values jsonb not null default '{}'::jsonb,
  price_minor bigint not null check (price_minor >= 0),
  currency char(3) not null,
  track_inventory boolean not null default true,
  weight_grams integer check (weight_grams is null or weight_grams >= 0),
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  unique (tenant_id,variant_id),
  unique (tenant_id,sku),
  foreign key (tenant_id,product_id) references commerce.products(tenant_id,product_id)
);

create table if not exists commerce.inventory_movements (
  movement_id text primary key,
  tenant_id text not null,
  variant_id text not null,
  movement_type text not null check (movement_type in ('opening-stock','purchase-received','sale-reserved','sale-released','sale-fulfilled','return-restocked','damage-writeoff','manual-adjustment')),
  quantity_delta integer not null check (quantity_delta <> 0),
  source_reference text not null,
  note text,
  actor_account_id text,
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  unique (tenant_id,source_reference,movement_type,variant_id),
  foreign key (tenant_id,variant_id) references commerce.product_variants(tenant_id,variant_id)
);
create index if not exists inventory_movements_balance_idx on commerce.inventory_movements(tenant_id,variant_id,occurred_at);
create or replace function commerce.reject_inventory_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'Inventory movements are append-only; post a correcting movement instead';
end;
$$;
drop trigger if exists inventory_movements_no_update on commerce.inventory_movements;
create trigger inventory_movements_no_update before update or delete on commerce.inventory_movements
for each row execute function commerce.reject_inventory_mutation();

create or replace view commerce.variant_stock_balances as
select tenant_id, variant_id, sum(quantity_delta)::bigint as quantity_on_hand
from commerce.inventory_movements
group by tenant_id,variant_id;

create table if not exists commerce.customers (
  customer_id text primary key,
  tenant_id text not null references commerce.merchant_tenants(tenant_id),
  display_name text,
  email text,
  phone text,
  marketing_consent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id,customer_id)
);
create index if not exists customers_tenant_created_idx on commerce.customers(tenant_id,created_at desc);

create unique index if not exists orders_tenant_order_unique_idx on commerce.orders(tenant_id,order_id);
alter table commerce.orders
  add column if not exists customer_id text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname='orders_customer_tenant_fk') then
    alter table commerce.orders add constraint orders_customer_tenant_fk
      foreign key (tenant_id,customer_id) references commerce.customers(tenant_id,customer_id);
  end if;
end $$;

create table if not exists commerce.order_items (
  order_item_id text primary key,
  tenant_id text not null,
  order_id text not null,
  product_id text not null,
  variant_id text,
  product_name_snapshot text not null,
  sku_snapshot text,
  quantity integer not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  line_total_minor bigint not null check (line_total_minor >= 0),
  currency char(3) not null,
  created_at timestamptz not null default now(),
  foreign key (tenant_id,order_id) references commerce.orders(tenant_id,order_id),
  foreign key (tenant_id,product_id) references commerce.products(tenant_id,product_id),
  foreign key (tenant_id,variant_id) references commerce.product_variants(tenant_id,variant_id),
  check (line_total_minor = quantity * unit_price_minor)
);

create table if not exists commerce.shipping_profiles (
  shipping_profile_id text primary key,
  tenant_id text not null references commerce.merchant_tenants(tenant_id),
  name text not null check (char_length(name) between 2 and 120),
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  unique (tenant_id,shipping_profile_id)
);
create table if not exists commerce.shipping_zones (
  shipping_zone_id text primary key,
  tenant_id text not null,
  shipping_profile_id text not null,
  zone_name text not null,
  countries text[] not null default '{}',
  rate_minor bigint not null check (rate_minor >= 0),
  currency char(3) not null,
  free_shipping_threshold_minor bigint check (free_shipping_threshold_minor is null or free_shipping_threshold_minor >= 0),
  foreign key (tenant_id,shipping_profile_id) references commerce.shipping_profiles(tenant_id,shipping_profile_id)
);

alter table commerce.product_categories enable row level security;
alter table commerce.product_tags enable row level security;
alter table commerce.products enable row level security;
alter table commerce.product_tag_assignments enable row level security;
alter table commerce.product_variants enable row level security;
alter table commerce.inventory_movements enable row level security;
alter table commerce.customers enable row level security;
alter table commerce.order_items enable row level security;
alter table commerce.shipping_profiles enable row level security;
alter table commerce.shipping_zones enable row level security;
revoke all on all tables in schema commerce from public,anon,authenticated;
grant select,insert,update,delete on all tables in schema commerce to service_role;
grant select on commerce.variant_stock_balances to service_role;
commit;
