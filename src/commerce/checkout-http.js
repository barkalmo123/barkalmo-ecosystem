import { CheckoutError } from "./checkout.js";

const JSON_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
});
const ORDER_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,127}$/;

function response(status, payload) {
  return new Response(JSON.stringify(payload), { status, headers: JSON_HEADERS });
}
function decodeBody(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new CheckoutError("INVALID_JSON", "A JSON request body is required.");
  let value;
  try { value = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new CheckoutError("INVALID_JSON", "The request body must contain valid JSON."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new CheckoutError("INVALID_JSON", "The request body must be a JSON object.");
  }
  return value;
}

/**
 * Gateway dispatch adapter for customer checkout.
 * The gateway must authenticate the bearer token and supply the verified identity.
 * No identity/account identifier is accepted from request JSON or query parameters.
 */
export function createCheckoutDispatch({ checkoutService, repository }) {
  if (!checkoutService || typeof checkoutService.createOrder !== "function") {
    throw new TypeError("A checkout service is required.");
  }
  if (!repository || typeof repository.transaction !== "function") {
    throw new TypeError("A transactional checkout repository is required.");
  }

  return async function dispatch(route, request) {
    if (route.productId !== "business-eshops") return response(404, { error: { code: "PRODUCT_ROUTE_NOT_FOUND" } });
    if (route.id === "checkout-order-create") {
      if (request.method !== "POST" || request.pathname !== "/v1/checkout/orders") {
        return response(404, { error: { code: "ROUTE_NOT_FOUND" } });
      }
      const input = decodeBody(request.body);
      const headerKey = request.headers.get("idempotency-key");
      if (headerKey && input.idempotencyKey && headerKey !== input.idempotencyKey) {
        return response(400, { error: { code: "IDEMPOTENCY_KEY_MISMATCH", message: "Use the same idempotency key in the request header and body." } });
      }
      input.idempotencyKey = headerKey || input.idempotencyKey;
      let result;
      try { result = await checkoutService.createOrder(input, request.identity); }
      catch (error) { return checkoutErrorResponse(error, request.requestId); }
      return response(result.reused ? 200 : 201, {
        data: {
          order: result.order,
          tracking: result.tracking,
          reused: result.reused
        }
      });
    }

    if (route.id === "checkout-order-read") {
      if (request.method !== "GET") return response(404, { error: { code: "ROUTE_NOT_FOUND" } });
      const match = /^\/v1\/checkout\/orders\/([^/]+)$/.exec(request.pathname);
      if (!match || !ORDER_ID.test(decodeURIComponent(match[1]))) {
        return response(404, { error: { code: "ORDER_NOT_FOUND", message: "The order was not found." } });
      }
      const orderId = decodeURIComponent(match[1]);
      let order;
      try {
        order = await repository.transaction((tx) => tx.findCustomerOrder({
          accountId: request.identity.subject,
          orderId
        }));
      } catch (error) { return checkoutErrorResponse(error, request.requestId); }
      if (!order) return response(404, { error: { code: "ORDER_NOT_FOUND", message: "The order was not found." } });
      return response(200, { data: { order } });
    }
    return response(404, { error: { code: "ROUTE_NOT_FOUND" } });
  };
}

export function checkoutErrorResponse(error, requestId) {
  if (error instanceof CheckoutError) {
    return response(error.status, { error: { code: error.code, message: error.message, requestId } });
  }
  if (error?.code === "IDEMPOTENCY_CONFLICT" || error?.code === "INSUFFICIENT_STOCK" || error?.code === "COMMERCE_CONFLICT") {
    return response(error.status || 409, { error: { code: error.code, message: error.message, requestId } });
  }
  return response(500, { error: { code: "CHECKOUT_FAILED", message: "Checkout could not be completed.", requestId } });
}
