import { createHash, randomBytes, randomUUID } from "node:crypto";

/**
 * PostgreSQL adapter for createCheckoutService.
 * Compatible with a node-postgres Pool (pool.connect/client.query).
 * Shipping and tax policy functions are mandatory and must return trusted
 * integer-minor-unit quotes; this adapter deliberately has no guessed defaults.
 */
export function createPostgresCheckoutRepository({
  pool,
  quoteShipping,
  calculateTax,
  idFactory = randomUUID,
  now = () => new Date(),
  trackingTokenTtlMs = 7 * 24 * 60 * 60 * 1000
}) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required.");
  if (typeof quoteShipping !== "function" || typeof calculateTax !== "function") {
    throw new TypeError("Configured shipping and tax policy functions are required.");
  }
  if (!Number.isSafeInteger(trackingTokenTtlMs) || trackingTokenTtlMs < 60_000) {
    throw new TypeError("Tracking token TTL must be at least one minute.");
  }

  return Object.freeze({
    async transaction(work) {
      const client = await pool.connect();
      let began = false;
      try {
        await client.query("begin");
        began = true;
        const tx = createTransactionAdapter({ client, quoteShipping, calculateTax, idFactory, now, trackingTokenTtlMs });
        const result = await work(tx);
        await client.query("commit");
        began = false;
        return result;
      } catch (error) {
        if (began) {
          try { await client.query("rollback"); } catch { /* preserve original failure */ }
        }
        throw mapPostgresError(error);
      } finally {
        client.release();
      }
    }
  });
}

function createTransactionAdapter({ client, quoteShipping, calculateTax, idFactory, now, trackingTokenTtlMs }) {
  return {
    async findPublishedStorefront(slug) {
      const { rows } = await client.query(
        `select s.storefront_id as "storefrontId", s.tenant_id as "tenantId",
                s.status, t.status as "tenantStatus",
                t.default_currency as currency
           from commerce.storefronts s
           join commerce.merchant_tenants t on t.tenant_id=s.tenant_id
          where s.slug=$1 and s.status='published' and t.status='active' and t.marketplace_terms_accepted_at is not null and t.marketplace_terms_version='2026-11-27-v1'
          limit 1`,
        [slug]
      );
      return rows[0] ?? null;
    },

    async findCustomerOrder({ accountId, orderId }) {
      const { rows } = await client.query(
        `select o.order_id as "orderId", o.currency,
                o.subtotal_minor as "subtotalMinor", o.tax_minor as "taxMinor",
                o.shipping_minor as "shippingMinor", o.total_minor as "totalMinor",
                o.payment_status as "paymentStatus", o.fulfilment_status as "fulfilmentStatus",
                o.created_at as "createdAt", s.name as "storefrontName",
                coalesce(jsonb_agg(jsonb_build_object(
                  'productName', i.product_name_snapshot,
                  'sku', i.sku_snapshot, 'quantity', i.quantity,
                  'unitPriceMinor', i.unit_price_minor,
                  'lineTotalMinor', i.line_total_minor, 'currency', i.currency
                )) filter (where i.order_item_id is not null), '[]'::jsonb) as items
           from commerce.orders o
           join commerce.storefronts s on s.tenant_id=o.tenant_id and s.storefront_id=o.storefront_id
           left join commerce.order_items i on i.tenant_id=o.tenant_id and i.order_id=o.order_id
          where o.customer_account_id=$1 and o.order_id=$2
          group by o.order_id,s.name
          limit 1`,
        [accountId, orderId]
      );
      return rows[0] ?? null;
    },

    async findOrderByIdempotencyKey({ accountId, storefrontId, idempotencyKey }) {
      const { rows } = await client.query(
        `select o.order_id as "orderId", o.currency,
                o.subtotal_minor as "subtotalMinor", o.tax_minor as "taxMinor",
                o.shipping_minor as "shippingMinor", o.total_minor as "totalMinor",
                o.payment_status as "paymentStatus", o.fulfilment_status as "fulfilmentStatus"
           from commerce.order_checkout_keys k
           join commerce.orders o on o.tenant_id=k.tenant_id and o.order_id=k.order_id
          where k.account_id=$1 and k.storefront_id=$2 and k.idempotency_key=$3
          limit 1`,
        [accountId, storefrontId, idempotencyKey]
      );
      return rows[0] ?? null;
    },

    async loadCheckoutProducts(tenantId, storefrontId, items) {
      const payload = items.map(({ productId, variantId, quantity }) => ({ product_id: productId, variant_id: variantId, quantity }));
      const { rows } = await client.query(
        `select p.product_id as "productId", v.variant_id as "variantId",
                p.storefront_id as "storefrontId", p.tenant_id as "tenantId",
                p.status, coalesce(v.status,'active') as "variantStatus",
                p.name, coalesce(v.sku,p.sku) as sku,
                coalesce(v.currency,p.currency) as currency,
                coalesce(v.price_minor,p.base_price_minor) as "priceMinor",
                coalesce(v.track_inventory,false) as "trackInventory"
           from jsonb_to_recordset($3::jsonb)
                as i(product_id text, variant_id text, quantity integer)
           join commerce.products p
             on p.product_id=i.product_id and p.tenant_id=$1
            and p.storefront_id=$2 and p.status='published'
           left join commerce.product_variants v
             on i.variant_id is not null and v.variant_id=i.variant_id
            and v.product_id=p.product_id and v.tenant_id=p.tenant_id
            and v.status='active'
          where i.variant_id is null or v.variant_id is not null`,
        [tenantId, storefrontId, JSON.stringify(payload)]
      );
      return rows;
    },

    quoteShipping(context) {
      return quoteShipping({ client, ...context });
    },

    calculateTax(context) {
      return calculateTax({ client, ...context });
    },

    async reserveInventory({ tenantId, orderId, items, expiresAt }) {
      const prefix = idFactory();
      await client.query(
        `select commerce.reserve_order_inventory($1,$2,$3::jsonb,$4,$5,$6)`,
        [tenantId, orderId, JSON.stringify(items.map((line) => ({
          variant_id: line.variantId, quantity: line.quantity
        }))), expiresAt, idFactory(), prefix]
      );
    },

    async upsertCustomer({ tenantId, accountId, displayName, email, phone, marketingConsent }) {
      const { rows } = await client.query(
        `insert into commerce.customers
          (customer_id,tenant_id,account_id,display_name,email,phone,marketing_consent)
         values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (tenant_id,account_id) where account_id is not null
         do update set display_name=excluded.display_name,
                       email=excluded.email, phone=excluded.phone,
                       marketing_consent=commerce.customers.marketing_consent or excluded.marketing_consent,
                       updated_at=now()
         returning customer_id as "customerId"`,
        [idFactory(),tenantId,accountId,displayName,email,phone,marketingConsent]
      );
      return rows[0];
    },

    async createOrder(order) {
      await client.query(
        `insert into commerce.orders
          (order_id,tenant_id,storefront_id,customer_id,customer_account_id,
           currency,subtotal_minor,tax_minor,shipping_minor,discount_minor,total_minor,
           payment_status,fulfilment_status,idempotency_key,delivery_method,
           delivery_address_snapshot,delivery_instructions,reservation_expires_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18)`,
        [order.orderId,order.tenantId,order.storefrontId,order.customerId,order.customerAccountId ?? null,
         order.currency,order.subtotalMinor,order.taxMinor,order.shippingMinor,order.discountMinor,
         order.totalMinor,order.paymentStatus,order.fulfilmentStatus,order.idempotencyKey,
         order.deliveryMethod,JSON.stringify(order.deliveryAddress),order.deliveryInstructions,order.reservationExpiresAt]
      );
      await client.query(
        `insert into commerce.order_checkout_keys
          (checkout_key_id,account_id,tenant_id,storefront_id,idempotency_key,order_id)
         values ($1,$2,$3,$4,$5,$6)`,
        [idFactory(),order.customerAccountId,order.tenantId,order.storefrontId,order.idempotencyKey,order.orderId]
      );
      await client.query(
        `insert into commerce.notification_outbox
          (notification_id,event_key,tenant_id,order_id,customer_id,event_type)
         values ($1,$2,$3,$4,$5,'order_received')
         on conflict (event_key) do nothing`,
        [idFactory(),"commerce:order-received:"+order.orderId,order.tenantId,order.orderId,order.customerId]
      );
      await client.query(
        `insert into commerce.customer_notifications
          (notification_id,event_key,account_id,tenant_id,order_id,event_type,title,body)
         select $1,$2,o.customer_account_id,o.tenant_id,o.order_id,'order_received','Order received',
                'Your order '+o.order_id+' has been received. You can follow payment and delivery updates here.'
         from commerce.orders o where o.order_id=$3 and o.customer_account_id is not null
         on conflict(event_key) do nothing`,
        [idFactory(),"commerce:order-received:"+order.orderId,order.orderId]
      );
      return { orderId: order.orderId };
    },

    async createOrderItems({ tenantId, orderId, items }) {
      for (const item of items) {
        await client.query(
          `insert into commerce.order_items
            (order_item_id,tenant_id,order_id,product_id,variant_id,
             product_name_snapshot,sku_snapshot,quantity,unit_price_minor,line_total_minor,currency)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [idFactory(),tenantId,orderId,item.productId,item.variantId,item.productNameSnapshot,
           item.skuSnapshot,item.quantity,item.unitPriceMinor,item.lineTotalMinor,item.currency]
        );
      }
    },

    async createTrackingGrant({ tenantId, orderId, customerId }) {
      const token = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const expiresAt = new Date(now().getTime() + trackingTokenTtlMs);
      await client.query(
        `insert into commerce.order_tracking_grants
          (grant_id,tenant_id,order_id,customer_id,token_sha256,expires_at)
         values ($1,$2,$3,$4,$5,$6)`,
        [idFactory(),tenantId,orderId,customerId,tokenHash,expiresAt]
      );
      return Object.freeze({ token, expiresAt: expiresAt.toISOString() });
    }
  };
}

function mapPostgresError(error) {
  if (error?.code === "23505" && String(error?.constraint ?? "").startsWith("order_checkout_keys_account_id_storefront_id_idempotency")) {
    const conflict = new Error("A checkout with this idempotency key already exists. Retry to retrieve its order.");
    conflict.code = "IDEMPOTENCY_CONFLICT";
    conflict.status = 409;
    return conflict;
  }
  if (String(error?.message ?? "").includes("INSUFFICIENT_STOCK")) {
    const conflict = new Error("One or more items no longer have enough available stock.");
    conflict.code = "INSUFFICIENT_STOCK";
    conflict.status = 409;
    return conflict;
  }
  if (error?.code === "23514") {
    const conflict = new Error("The requested stock or merchant state is no longer available.");
    conflict.code = "COMMERCE_CONFLICT";
    conflict.status = 409;
    return conflict;
  }
  return error;
}
