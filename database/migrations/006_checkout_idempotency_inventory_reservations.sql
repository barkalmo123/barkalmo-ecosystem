-- Durable checkout idempotency, delivery snapshots and stock reservations.
-- PROPOSAL ONLY: review and test on staging before applying. Requires migrations 003-005.
begin;

create unique index if not exists storefronts_tenant_storefront_uq
  on commerce.storefronts(tenant_id,storefront_id);

alter table commerce.orders
  add column if not exists customer_account_id text,
  add column if not exists idempotency_key text,
  add column if not exists delivery_method text,
  add column if not exists delivery_address_snapshot jsonb,
  add column if not exists delivery_instructions text,
  add column if not exists reservation_expires_at timestamptz;

alter table commerce.orders
  drop constraint if exists orders_delivery_method_check;
alter table commerce.orders
  add constraint orders_delivery_method_check
  check (delivery_method is null or delivery_method in ('delivery','collection'));

create index if not exists orders_customer_account_idx
  on commerce.orders(customer_account_id, created_at desc)
  where customer_account_id is not null;

alter table commerce.customers add column if not exists account_id text;
create unique index if not exists customers_tenant_account_uq
  on commerce.customers(tenant_id, account_id) where account_id is not null;

create table if not exists commerce.order_checkout_keys (
  checkout_key_id text primary key,
  account_id text not null,
  tenant_id text not null,
  storefront_id text not null,
  idempotency_key text not null,
  order_id text not null,
  created_at timestamptz not null default now(),
  unique(account_id, storefront_id, idempotency_key),
  unique(tenant_id, order_id),
  foreign key(tenant_id, storefront_id) references commerce.storefronts(tenant_id, storefront_id),
  foreign key(tenant_id, order_id) references commerce.orders(tenant_id, order_id)
);
create index if not exists order_checkout_keys_order_idx
  on commerce.order_checkout_keys(tenant_id, order_id);

create table if not exists commerce.inventory_reservations (
  reservation_id text primary key,
  tenant_id text not null,
  order_id text not null,
  status text not null default 'reserved'
    check(status in ('reserved','fulfilled','released','expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(tenant_id, order_id),
  foreign key(tenant_id, order_id) references commerce.orders(tenant_id, order_id)
);
create index if not exists inventory_reservations_expiry_idx
  on commerce.inventory_reservations(expires_at)
  where status='reserved';

create table if not exists commerce.inventory_reservation_lines (
  reservation_line_id text primary key,
  tenant_id text not null,
  reservation_id text not null references commerce.inventory_reservations(reservation_id),
  order_id text not null,
  variant_id text not null,
  quantity integer not null check(quantity > 0),
  created_at timestamptz not null default now(),
  unique(tenant_id, order_id, variant_id),
  foreign key(tenant_id, variant_id) references commerce.product_variants(tenant_id, variant_id),
  foreign key(tenant_id, order_id) references commerce.orders(tenant_id, order_id)
);
create index if not exists inventory_reservation_lines_variant_idx
  on commerce.inventory_reservation_lines(tenant_id, variant_id);

create table if not exists commerce.order_tracking_grants (
  grant_id text primary key,
  tenant_id text not null,
  order_id text not null,
  customer_id text not null,
  token_sha256 char(64) not null unique check(token_sha256 ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key(tenant_id, order_id) references commerce.orders(tenant_id, order_id),
  foreign key(tenant_id, customer_id) references commerce.customers(tenant_id, customer_id)
);
create index if not exists order_tracking_grants_order_idx
  on commerce.order_tracking_grants(tenant_id, order_id);

alter table commerce.order_checkout_keys enable row level security;
alter table commerce.inventory_reservations enable row level security;
alter table commerce.inventory_reservation_lines enable row level security;
alter table commerce.order_tracking_grants enable row level security;
revoke all on commerce.order_checkout_keys, commerce.inventory_reservations,
  commerce.inventory_reservation_lines, commerce.order_tracking_grants
  from public, anon, authenticated;
grant select, insert, update, delete on commerce.order_checkout_keys,
  commerce.inventory_reservations, commerce.inventory_reservation_lines,
  commerce.order_tracking_grants to service_role;

-- Lock variants in deterministic order, then calculate available quantity from the
-- append-only movement balance. sale-reserved movements reduce available stock;
-- sale-released movements restore it. A fulfilled reservation remains deducted.
create or replace function commerce.reserve_order_inventory(
  p_tenant_id text, p_order_id text, p_lines jsonb, p_expires_at timestamptz,
  p_reservation_id text, p_movement_id_prefix text
) returns void
language plpgsql security definer
set search_path = commerce, pg_temp
as $$
declare
  v_line record;
  v_variant commerce.product_variants%rowtype;
  v_available bigint;
  v_existing commerce.inventory_reservations%rowtype;
begin
  if not exists (select 1 from commerce.orders o where o.tenant_id=p_tenant_id and o.order_id=p_order_id) then
    raise exception 'ORDER_NOT_FOUND' using errcode='P0002';
  end if;
  if p_expires_at <= now() then
    raise exception 'RESERVATION_EXPIRY_INVALID' using errcode='22023';
  end if;
  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'RESERVATION_LINES_INVALID' using errcode='22023';
  end if;

  select * into v_existing from commerce.inventory_reservations
   where tenant_id=p_tenant_id and order_id=p_order_id for update;
  if found then
    if v_existing.status='reserved' and v_existing.expires_at > now() then return; end if;
    raise exception 'RESERVATION_ALREADY_EXISTS' using errcode='23505';
  end if;

  insert into commerce.inventory_reservations(reservation_id,tenant_id,order_id,status,expires_at)
  values(p_reservation_id,p_tenant_id,p_order_id,'reserved',p_expires_at);

  for v_line in
    select x.variant_id, sum(x.quantity)::integer as quantity
      from jsonb_to_recordset(p_lines) as x(variant_id text, quantity integer)
     where x.variant_id is not null
     group by x.variant_id order by x.variant_id
  loop
    if v_line.quantity <= 0 then raise exception 'RESERVATION_QUANTITY_INVALID' using errcode='22023'; end if;
    select * into v_variant from commerce.product_variants
     where tenant_id=p_tenant_id and variant_id=v_line.variant_id for update;
    if not found then raise exception 'VARIANT_NOT_FOUND' using errcode='P0002'; end if;
    if v_variant.status <> 'active' then raise exception 'VARIANT_UNAVAILABLE' using errcode='23514'; end if;
    if v_variant.track_inventory then
      select coalesce(sum(quantity_delta),0) into v_available
        from commerce.inventory_movements
       where tenant_id=p_tenant_id and variant_id=v_line.variant_id;
      if v_available < v_line.quantity then
        raise exception 'INSUFFICIENT_STOCK' using errcode='23514';
      end if;
      insert into commerce.inventory_movements(
        movement_id,tenant_id,variant_id,movement_type,quantity_delta,
        source_reference,note,occurred_at
      ) values(
        p_movement_id_prefix || '-' || v_line.variant_id,
        p_tenant_id,v_line.variant_id,'sale-reserved',-v_line.quantity,
        p_order_id,'Checkout stock reservation',now()
      );
    end if;
    insert into commerce.inventory_reservation_lines(
      reservation_line_id,tenant_id,reservation_id,order_id,variant_id,quantity
    ) values(
      p_movement_id_prefix || '-line-' || v_line.variant_id,
      p_tenant_id,p_reservation_id,p_order_id,v_line.variant_id,v_line.quantity
    );
  end loop;
end;
$$;

create or replace function commerce.release_expired_inventory_reservations(
  p_limit integer default 100
) returns integer
language plpgsql security definer
set search_path = commerce, pg_temp
as $$
declare
  v_res record;
  v_line record;
  v_count integer := 0;
  v_movement_id text;
begin
  if p_limit < 1 or p_limit > 1000 then
    raise exception 'INVALID_BATCH_LIMIT' using errcode='22023';
  end if;
  for v_res in
    select * from commerce.inventory_reservations
     where status='reserved' and expires_at <= now()
     order by expires_at
     for update skip locked
     limit p_limit
  loop
    for v_line in
      select * from commerce.inventory_reservation_lines
       where tenant_id=v_res.tenant_id and order_id=v_res.order_id
       order by variant_id
    loop
      -- No release movement for untracked variants: they have no sale-reserved movement.
      if exists (
        select 1 from commerce.inventory_movements
         where tenant_id=v_line.tenant_id and variant_id=v_line.variant_id
           and source_reference=v_line.order_id and movement_type='sale-reserved'
      ) then
        v_movement_id := 'release-' || v_res.reservation_id || '-' || v_line.variant_id;
        insert into commerce.inventory_movements(
          movement_id,tenant_id,variant_id,movement_type,quantity_delta,
          source_reference,note,occurred_at
        ) values(
          v_movement_id,v_line.tenant_id,v_line.variant_id,'sale-released',
          v_line.quantity,v_res.order_id,'Expired checkout reservation released',now()
        ) on conflict (tenant_id,source_reference,movement_type,variant_id) do nothing;
      end if;
    end loop;
    update commerce.inventory_reservations
       set status='expired',updated_at=now()
     where reservation_id=v_res.reservation_id;
    update commerce.orders set reservation_expires_at=null
     where tenant_id=v_res.tenant_id and order_id=v_res.order_id
       and payment_status in ('unpaid','failed');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function commerce.mark_inventory_reservation_fulfilled(
  p_tenant_id text,p_order_id text
) returns void
language plpgsql security definer
set search_path = commerce, pg_temp
as $$
begin
  update commerce.inventory_reservations
     set status='fulfilled',updated_at=now()
   where tenant_id=p_tenant_id and order_id=p_order_id
     and status='reserved' and expires_at > now();
  if not found then raise exception 'ACTIVE_RESERVATION_NOT_FOUND' using errcode='P0002'; end if;
end;
$$;

revoke all on function commerce.reserve_order_inventory(text,text,jsonb,timestamptz,text,text) from public,anon,authenticated;
revoke all on function commerce.release_expired_inventory_reservations(integer) from public,anon,authenticated;
revoke all on function commerce.mark_inventory_reservation_fulfilled(text,text) from public,anon,authenticated;
grant execute on function commerce.reserve_order_inventory(text,text,jsonb,timestamptz,text,text) to service_role;
grant execute on function commerce.release_expired_inventory_reservations(integer) to service_role;
grant execute on function commerce.mark_inventory_reservation_fulfilled(text,text) to service_role;

comment on table commerce.inventory_reservations is 'Backend-only reservation state; sale-reserved movements deduct available stock until release or fulfilment.';
comment on table commerce.order_checkout_keys is 'Customer/storefront-scoped idempotency keys for checkout order creation.';
comment on table commerce.order_tracking_grants is 'Stores only SHA-256 hashes of one-time customer tracking tokens.';
commit;
