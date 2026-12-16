export const cinemaStudioRoutes = Object.freeze([
  Object.freeze({
    id: "cinema-studio-payments-webhook",
    productId: "barkalmo-cinema-studio",
    pathPrefix: "/api/v1/cinema/payments/paystack/webhook",
    methods: Object.freeze(["POST"]),
    authenticationRequired: false,
    requiredCapabilities: Object.freeze([]),
    maxBodyBytes: 256000
  }),
  Object.freeze({
    id: "cinema-studio-api",
    productId: "barkalmo-cinema-studio",
    pathPrefix: "/api/v1/cinema",
    methods: Object.freeze(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    authenticationRequired: true,
    requiredCapabilities: Object.freeze([]),
    maxBodyBytes: 8 * 1024 * 1024
  })
]);
