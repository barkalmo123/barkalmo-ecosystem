/**
 * Explicit customer-facing checkout routes. Authentication, capability checks,
 * rate limiting and fixed dispatch are supplied by createGatewayHandler.
 */
export const commerceCheckoutRoutes = Object.freeze([
  Object.freeze({
    id: "checkout-order-create",
    productId: "business-eshops",
    pathPrefix: "/v1/checkout/orders",
    methods: ["POST"],
    authenticationRequired: true,
    requiredCapabilities: ["commerce:checkout:create"]
  }),
  Object.freeze({
    id: "checkout-order-read",
    productId: "business-eshops",
    pathPrefix: "/v1/checkout/orders",
    methods: ["GET"],
    authenticationRequired: true,
    requiredCapabilities: ["commerce:orders:read"]
  })
]);
