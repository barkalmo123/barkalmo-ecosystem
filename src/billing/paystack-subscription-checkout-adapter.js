/**
 * Paystack subscription checkout adapter.
 * Trusted server adapters provide prices, customer identity and durable references.
 * A browser redirect is never proof of payment.
 */
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const text = value => typeof value === "string" && value.trim().length > 0;
const safeMinor = value => Number.isSafeInteger(value) && value > 0;
const safeCurrency = value => typeof value === "string" && /^[A-Z]{3}$/.test(value);

async function readPaystack(response) {
  const raw = await response.text();
  if (raw.length > 128 * 1024) fail("PAYSTACK_RESPONSE_TOO_LARGE", "Paystack response exceeded the allowed size.");
  let body;
  try { body = JSON.parse(raw); } catch { fail("PAYSTACK_RESPONSE_INVALID", "Paystack returned invalid JSON."); }
  if (!response.ok || body?.status !== true || !body?.data) {
    fail("PAYSTACK_REQUEST_FAILED", "Paystack did not accept or verify the subscription transaction.");
  }
  return body.data;
}
function stableReference(value) {
  if (!text(value) || !/^[A-Za-z0-9_-]{8,100}$/.test(value)) {
    fail("INVALID_PAYMENT_REFERENCE", "A stable, valid idempotency reference is required.");
  }
  return value;
}

export function createPaystackSubscriptionCheckoutAdapter({
  env = process.env, fetchImpl = fetch, quoteResolver, customerResolver,
  checkoutRepository, callbackUrl = env.BARKALMO_AI_SUBSCRIPTION_CALLBACK_URL
} = {}) {
  const secretKey = env.BARKALMO_PAYSTACK_SECRET_KEY;
  if (!text(secretKey)) fail("PAYSTACK_NOT_CONFIGURED", "The server-side Paystack secret key is not configured.");
  if (typeof quoteResolver?.resolve !== "function" ||
      typeof customerResolver?.resolve !== "function" ||
      typeof checkoutRepository?.recordInitialized !== "function" ||
      typeof checkoutRepository?.getByReference !== "function" || typeof checkoutRepository?.reserve !== "function") {
    fail("PAYSTACK_ADAPTER_DEPENDENCIES_MISSING", "Trusted quote, customer and checkout repository adapters are required.");
  }
  if (typeof fetchImpl !== "function") fail("PAYSTACK_FETCH_UNAVAILABLE", "A server-side HTTP client is required.");
  if (!text(callbackUrl) || !callbackUrl.startsWith("https://")) {
    fail("PAYSTACK_CALLBACK_NOT_CONFIGURED", "A public HTTPS subscription callback URL must be configured.");
  }
  const headers = { authorization: "Bearer " + secretKey, "content-type": "application/json" };

  async function request(path, { method = "POST", body } = {}) {
    const response = await fetchImpl("https://api.paystack.co" + path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(20000)
    });
    return readPaystack(response);
  }

  return Object.freeze({
    async createCheckout({ accountId, subscriptionId, planId, interval, idempotencyKey }) {
      if (![accountId, subscriptionId, planId, idempotencyKey].every(text) ||
          !["month", "year"].includes(interval)) {
        fail("INVALID_SUBSCRIPTION_CHECKOUT", "A valid account, subscription, plan, interval and idempotency key are required.");
      }
      const reference = stableReference(idempotencyKey);
      const prior = await checkoutRepository.getByReference({ reference });
      if (prior) {
        if (prior.accountId !== accountId || prior.subscriptionId !== subscriptionId ||
            prior.planId !== planId || prior.interval !== interval) {
          fail("PAYMENT_REFERENCE_CONFLICT", "The payment reference is already associated with a different subscription.");
        }
        if (prior.status === "paid") fail("PAYMENT_ALREADY_COMPLETED", "This subscription checkout has already been paid.");
        if (!text(prior.authorizationUrl) || !text(prior.accessCode)) fail("PAYMENT_CHECKOUT_IN_PROGRESS", "This checkout reference is already being initialized. Retry shortly.");
        return Object.freeze({ reference, authorizationUrl: prior.authorizationUrl, accessCode: prior.accessCode, reused: true });
      }
      const [quote, customer] = await Promise.all([
        quoteResolver.resolve({ accountId, planId, interval }),
        customerResolver.resolve({ accountId })
      ]);
      if (!quote || quote.planId !== planId || quote.interval !== interval ||
          !safeMinor(quote.amountMinor) || !safeCurrency(quote.currency)) {
        fail("TRUSTED_SUBSCRIPTION_QUOTE_INVALID", "The trusted plan catalogue did not return a valid amount and currency in minor units.");
      }
      if (!customer || !text(customer.email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) {
        fail("SUBSCRIPTION_CUSTOMER_EMAIL_REQUIRED", "A verified customer email is required for Paystack checkout.");
      }
      const reservation = await checkoutRepository.reserve({ reference, accountId, subscriptionId, planId, interval, amountMinor: quote.amountMinor, currency: quote.currency });
      if (!reservation?.reserved) fail("PAYMENT_CHECKOUT_IN_PROGRESS", "This checkout reference is already being initialized. Retry shortly.");
      const data = await request("/transaction/initialize", { body: {
        email: customer.email, amount: quote.amountMinor, currency: quote.currency,
        reference, callback_url: callbackUrl,
        metadata: { purpose: "barkalmo_subscription", account_id: accountId,
          subscription_id: subscriptionId, plan_id: planId, interval }
      }});
      if (!text(data.authorization_url) || !text(data.access_code) || data.reference !== reference) {
        fail("PAYSTACK_CHECKOUT_RESPONSE_INVALID", "Paystack did not return a valid authorization URL and matching reference.");
      }
      await checkoutRepository.recordInitialized({
        reference, accountId, subscriptionId, planId, interval,
        amountMinor: quote.amountMinor, currency: quote.currency,
        authorizationUrl: data.authorization_url, accessCode: data.access_code,
        provider: "paystack", status: "initialized"
      });
      return Object.freeze({ reference, authorizationUrl: data.authorization_url, accessCode: data.access_code, reused: false });
    },

    async verifyCheckout({ reference, accountId, subscriptionId }) {
      const safeRef = stableReference(reference);
      if (!text(accountId) || !text(subscriptionId)) {
        fail("SUBSCRIPTION_IDENTITY_REQUIRED", "The trusted account and subscription identity are required.");
      }
      const checkout = await checkoutRepository.getByReference({ reference: safeRef });
      if (!checkout || checkout.accountId !== accountId || checkout.subscriptionId !== subscriptionId) {
        fail("SUBSCRIPTION_CHECKOUT_NOT_FOUND", "The checkout does not belong to this account and subscription.");
      }
      const data = await request("/transaction/verify/" + encodeURIComponent(safeRef), { method: "GET" });
      const valid = data.reference === safeRef && data.status === "success" &&
        data.amount === checkout.amountMinor && data.currency === checkout.currency &&
        data.metadata?.purpose === "barkalmo_subscription" &&
        data.metadata?.account_id === accountId && data.metadata?.subscription_id === subscriptionId &&
        data.metadata?.plan_id === checkout.planId && data.metadata?.interval === checkout.interval;
      if (!valid) return Object.freeze({ verified: false, status: data.status || "unverified", reference: safeRef });
      const paidAt = new Date(data.paid_at || data.transaction_date);
      if (!Number.isFinite(paidAt.getTime())) fail("PAYSTACK_PAYMENT_TIMESTAMP_INVALID", "Paystack did not return a valid payment timestamp.");
      return Object.freeze({
        verified: true, status: "success", provider: "paystack", reference: safeRef,
        accountId, subscriptionId, planId: checkout.planId, interval: checkout.interval,
        amountMinor: checkout.amountMinor, currency: checkout.currency, paidAt: paidAt.toISOString()
      });
    }
  });
}
