const MAX_LINES = 50;
const MAX_QUANTITY = 99;
const CURRENCY = /^[A-Z]{3}$/;
const ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,127}$/;

export class CheckoutError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "CheckoutError";
    this.code = code;
    this.status = status;
  }
}

function requiredText(value, field, max = 200) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new CheckoutError("INVALID_CHECKOUT", `${field} is required and must be at most ${max} characters.`);
  }
  return value.trim();
}
function safeMinor(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new CheckoutError("INVALID_PRICE", `${field} must be a non-negative safe integer in minor units.`, 500);
  }
  return value;
}
function safeAdd(a, b, field) {
  const result = a + b;
  if (!Number.isSafeInteger(result)) throw new CheckoutError("AMOUNT_OVERFLOW", `${field} exceeds the supported amount.`);
  return result;
}
function normalizeItems(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_LINES) {
    throw new CheckoutError("INVALID_ITEMS", `Provide between 1 and ${MAX_LINES} distinct basket lines.`);
  }
  const seen = new Set();
  return items.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new CheckoutError("INVALID_ITEMS", "Each basket line must be an object.");
    const productId = requiredText(item.productId, "Product ID", 128);
    const variantId = item.variantId == null ? null : requiredText(item.variantId, "Variant ID", 128);
    const key = variantId ?? productId;
    if (seen.has(key)) throw new CheckoutError("DUPLICATE_LINE", "Combine quantities for the same product or variant.");
    seen.add(key);
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_QUANTITY) {
      throw new CheckoutError("INVALID_QUANTITY", `Quantity must be between 1 and ${MAX_QUANTITY}.`);
    }
    return Object.freeze({ productId, variantId, quantity: item.quantity });
  });
}

/**
 * Server-side checkout orchestration. All trust, persistence and stock operations
 * are injected. The transaction adapter MUST use one DB transaction and the
 * inventory adapter MUST lock/update stock atomically (e.g. conditional UPDATE).
 *
 * Required repository methods:
 * transaction(work), findOrderByIdempotencyKey({ accountId, storefrontId, idempotencyKey }),
 * findPublishedStorefront(slug), loadCheckoutProducts(tenantId,storefrontId,items),
 * quoteShipping(...), calculateTax(...), reserveInventory(...),
 * upsertCustomer(...), createOrder(...), createOrderItems(...),
 * createTrackingGrant(...).
 */
export function createCheckoutService({ repository, idFactory = () => globalThis.crypto.randomUUID(), clock = () => new Date() }) {
  if (!repository || typeof repository.transaction !== "function") {
    throw new TypeError("A transactional commerce repository is required.");
  }
  const methods = ["findOrderByIdempotencyKey","findPublishedStorefront","loadCheckoutProducts","quoteShipping","calculateTax","reserveInventory","upsertCustomer","createOrder","createOrderItems","createTrackingGrant"];
  for (const method of methods) if (typeof repository[method] !== "function") throw new TypeError(`Repository method ${method} is required.`);

  return Object.freeze({
    async createOrder(input, identity) {
      if (!identity || typeof identity.subject !== "string" || !identity.subject) {
        throw new CheckoutError("AUTHENTICATION_REQUIRED", "A verified customer session is required.", 401);
      }
      const storefrontSlug = requiredText(input?.storefrontSlug, "Storefront", 100).toLowerCase();
      const idempotencyKey = requiredText(input?.idempotencyKey, "Idempotency key", 128);
      if (!ID.test(idempotencyKey)) throw new CheckoutError("INVALID_IDEMPOTENCY_KEY", "The idempotency key format is invalid.");
      const items = normalizeItems(input?.items);
      const customer = {
        accountId: identity.subject,
        displayName: requiredText(input?.customer?.displayName, "Customer name", 120),
        email: requiredText(input?.customer?.email, "Customer email", 254).toLowerCase(),
        phone: requiredText(input?.customer?.phone, "Customer phone", 32),
        marketingConsent: input?.customer?.marketingConsent === true
      };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) throw new CheckoutError("INVALID_EMAIL", "A valid customer email is required.");
      const address = {
        countryCode: requiredText(input?.deliveryAddress?.countryCode, "Country code", 2).toUpperCase(),
        locality: requiredText(input?.deliveryAddress?.locality, "City or locality", 100),
        addressLine: requiredText(input?.deliveryAddress?.addressLine, "Delivery address", 240),
        postalCode: typeof input?.deliveryAddress?.postalCode === "string" ? input.deliveryAddress.postalCode.trim().slice(0, 24) : null
      };
      if (!/^[A-Z]{2}$/.test(address.countryCode)) throw new CheckoutError("INVALID_ADDRESS", "Country code must be ISO alpha-2.");
      const deliveryMethod = input?.deliveryMethod;
      if (!["delivery","collection"].includes(deliveryMethod)) throw new CheckoutError("INVALID_DELIVERY_METHOD", "Choose delivery or collection.");

      return repository.transaction(async (tx) => {
        const prior = await tx.findOrderByIdempotencyKey(identity.subject, idempotencyKey);
        if (prior) return Object.freeze({ order: Object.freeze({\n          orderId: prior.orderId, currency: prior.currency, subtotalMinor: prior.subtotalMinor,\n          taxMinor: prior.taxMinor, shippingMinor: prior.shippingMinor, totalMinor: prior.totalMinor,\n          paymentStatus: prior.paymentStatus, fulfilmentStatus: prior.fulfilmentStatus\n        }), tracking: null, reused: true });

        const storefront = await tx.findPublishedStorefront(storefrontSlug);
        if (!storefront || storefront.status !== "published" || storefront.tenantStatus !== "active") {
          throw new CheckoutError("STOREFRONT_UNAVAILABLE", "This shop is not currently available.", 404);
        }
        const prior = await tx.findOrderByIdempotencyKey({
          accountId: identity.subject, storefrontId: storefront.storefrontId, idempotencyKey
        });
        if (prior) return Object.freeze({ order: Object.freeze({
          orderId: prior.orderId, currency: prior.currency, subtotalMinor: prior.subtotalMinor,
          taxMinor: prior.taxMinor, shippingMinor: prior.shippingMinor, totalMinor: prior.totalMinor,
          paymentStatus: prior.paymentStatus, fulfilmentStatus: prior.fulfilmentStatus
        }), tracking: null, reused: true });
        const products = await tx.loadCheckoutProducts(storefront.tenantId, storefront.storefrontId, items);
        if (!Array.isArray(products) || products.length !== items.length) {
          throw new CheckoutError("PRODUCT_UNAVAILABLE", "One or more basket items are unavailable.", 409);
        }
        const byKey = new Map(products.map((p) => [p.variantId ?? p.productId, p]));
        let subtotalMinor = 0;
        const snapshots = items.map((line) => {
          const product = byKey.get(line.variantId ?? line.productId);
          if (!product || product.productId !== line.productId || product.storefrontId !== storefront.storefrontId ||
              product.tenantId !== storefront.tenantId || product.status !== "published" ||
              (line.variantId && (product.variantId !== line.variantId || product.variantStatus !== "active"))) {
            throw new CheckoutError("PRODUCT_UNAVAILABLE", "One or more basket items are no longer available.", 409);
          }
          if (!CURRENCY.test(product.currency)) throw new CheckoutError("INVALID_CURRENCY", "A product has an invalid currency.", 500);
          if (product.currency !== storefront.currency) throw new CheckoutError("MIXED_CURRENCY", "All items in a shop must use its storefront currency.", 409);
          const unitPriceMinor = safeMinor(product.priceMinor, "Product price");
          const lineTotalMinor = unitPriceMinor * line.quantity;
          if (!Number.isSafeInteger(lineTotalMinor)) throw new CheckoutError("AMOUNT_OVERFLOW", "Basket line amount is too large.");
          subtotalMinor = safeAdd(subtotalMinor, lineTotalMinor, "Basket subtotal");
          return Object.freeze({
            productId: product.productId, variantId: product.variantId ?? null,
            productNameSnapshot: requiredText(product.name, "Product name", 180),
            skuSnapshot: typeof product.sku === "string" ? product.sku.slice(0, 100) : null,
            quantity: line.quantity, unitPriceMinor, lineTotalMinor, currency: product.currency
          });
        });
        const currency = storefront.currency;
        const shipping = await tx.quoteShipping({ tenantId: storefront.tenantId, storefrontId: storefront.storefrontId, address, deliveryMethod, subtotalMinor, currency });
        if (!shipping || shipping.currency !== currency) throw new CheckoutError("SHIPPING_UNAVAILABLE", "Shipping is not available for this destination.", 409);
        const shippingMinor = safeMinor(shipping.amountMinor, "Shipping amount");
        const tax = await tx.calculateTax({ tenantId: storefront.tenantId, address, snapshots, subtotalMinor, shippingMinor, currency });
        if (!tax || tax.currency !== currency) throw new CheckoutError("TAX_UNAVAILABLE", "The tax quote could not be confirmed.", 409);
        const taxMinor = safeMinor(tax.amountMinor, "Tax amount");
        const discountMinor = 0;
        const totalMinor = safeAdd(safeAdd(subtotalMinor, shippingMinor, "Order total"), taxMinor, "Order total");
        if (totalMinor < discountMinor) throw new CheckoutError("INVALID_TOTAL", "The order total is invalid.", 500);
        const orderId = idFactory();
        if (typeof orderId !== "string" || !ID.test(orderId)) throw new CheckoutError("ID_GENERATION_FAILED", "Unable to create an order reference.", 500);

        const reservationExpiresAt = new Date(clock().getTime() + 15 * 60 * 1000);
        const customerRecord = await tx.upsertCustomer({ tenantId: storefront.tenantId, ...customer });
        const order = await tx.createOrder({
          orderId, tenantId: storefront.tenantId, storefrontId: storefront.storefrontId,
          customerId: customerRecord.customerId, customerAccountId: identity.subject,
          currency, subtotalMinor, taxMinor, shippingMinor, discountMinor, totalMinor,
          paymentStatus: "unpaid", fulfilmentStatus: "new", idempotencyKey, deliveryMethod,
          deliveryAddress: address, deliveryInstructions: typeof input.deliveryInstructions === "string" ? input.deliveryInstructions.trim().slice(0, 500) : null,
          reservationExpiresAt
        });
        // Order, stock reservation, and line snapshots commit or roll back together.
        await tx.reserveInventory({ tenantId: storefront.tenantId, orderId, items: snapshots, expiresAt: reservationExpiresAt });
        await tx.createOrderItems({ tenantId: storefront.tenantId, orderId, items: snapshots });
        const tracking = await tx.createTrackingGrant({ tenantId: storefront.tenantId, orderId, customerId: customerRecord.customerId });
        return Object.freeze({
          order: Object.freeze({ orderId: order.orderId, currency, subtotalMinor, taxMinor, shippingMinor, totalMinor, paymentStatus: "unpaid", fulfilmentStatus: "new" }),
          tracking: Object.freeze(tracking),
          reused: false
        });
      });
    }
  });
}
