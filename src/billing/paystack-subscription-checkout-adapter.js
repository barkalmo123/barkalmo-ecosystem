import { randomUUID } from "node:crypto";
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
  if (response.status === 404) fail("PAYSTACK_TRANSACTION_NOT_FOUND", "Paystack has no transaction for this reference.");
  if (!response.ok || body?.status !== true || !body?.data) {
    fail("PAYSTACK_REQUEST_FAILED", "Paystack did not accept or verify the subscription transaction.");
  }
  return body.data;
}
function stableReference(value) {
  if (!text(value) || !/^[A-Za-z0-9_-]{8,100}$/.test(value)) {
    fail("INVALID_PAYMENT_REFERENCE", "A valid Paystack transaction reference is required.");
  }
  return value;
}

export function createPaystackSubscriptionCheckoutAdapter({
  env = process.env, fetchImpl = fetch, quoteResolver, customerResolver, resolveCentralPaystackAccount,
  checkoutRepository, callbackUrl = env.BARKALMO_AI_SUBSCRIPTION_CALLBACK_URL
} = {}) {
  if (typeof resolveCentralPaystackAccount !== "function") fail("PAYMENT_ACCOUNT_RESOLVER_REQUIRED", "The central Barkalmo payment account resolver is required.");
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
  async function request(path, { method = "POST", body, secretKey } = {}) {
    if (!text(secretKey)) fail("PAYMENT_ACCOUNT_CREDENTIALS_MISSING", "The pinned central payment account has no usable secret.");
    const headers = { authorization: "Bearer " + secretKey, "content-type": "application/json" };
    const response = await fetchImpl("https://api.paystack.co" + path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(20000)
    });
    return readPaystack(response);
  }

  return Object.freeze({
    async createCheckout({ accountId, subscriptionId, planId, interval, idempotencyKey, saveCardForRenewal = false, renewalConsentVersion = null }) {
      if (![accountId, subscriptionId, planId, idempotencyKey].every(text) ||
          !["month", "year"].includes(interval)) {
        fail("INVALID_SUBSCRIPTION_CHECKOUT", "A valid account, subscription, plan, interval and idempotency key are required.");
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
      const candidateReference = "bai-" + randomUUID().replaceAll("-", "");
      const selectedAccount = await resolveCentralPaystackAccount({currency: quote.currency});
      if (!text(selectedAccount?.accountId) || !text(selectedAccount?.credentials?.secretKey)) fail("PAYMENT_ACCOUNT_UNAVAILABLE", "No verified central Barkalmo payment account is available.");
      const reservation = await checkoutRepository.reserve({
        reference: candidateReference, accountId, subscriptionId, planId, interval,
        amountMinor: quote.amountMinor, currency: quote.currency, customerEmail: customer.email,
        providerAccountId: selectedAccount.accountId, saveCardForRenewal, renewalConsentVersion
      });
      let centralAccount = selectedAccount;
      if (!reservation?.reserved) {
        const prior = reservation?.prior;
        if (!prior) fail("PAYMENT_CHECKOUT_IN_PROGRESS", "The existing checkout is being recovered. Retry shortly.");
        if (!text(prior.providerAccountId)) fail("PAYMENT_ACCOUNT_UNLINKED", "This existing checkout has no pinned provider account and requires manual reconciliation.");
        centralAccount = await resolveCentralPaystackAccount({currency: prior.currency, accountId: prior.providerAccountId});
        if (prior.status === "paid") fail("PAYMENT_ALREADY_COMPLETED", "This subscription checkout has already been paid.");
        const ageMs = Date.now() - new Date(prior.createdAt || prior.updatedAt).getTime();
        if (prior.status === "initialized" && text(prior.authorizationUrl) && text(prior.accessCode) &&
            Number.isFinite(ageMs) && ageMs < 5 * 60 * 1000) {
          return Object.freeze({ reference: prior.reference, authorizationUrl: prior.authorizationUrl, accessCode: prior.accessCode, reused: true });
        }
        if (!["initializing", "initialized"].includes(prior.status) || !Number.isFinite(ageMs) || ageMs < 5 * 60 * 1000) {
          fail("PAYMENT_CHECKOUT_IN_PROGRESS", "This checkout is still initializing. Retry shortly.");
        }
        let providerState;
        try {
          const data = await request("/transaction/verify/" + encodeURIComponent(prior.reference), { method: "GET", secretKey: centralAccount.credentials.secretKey });
          providerState = data.status;
          if (data.reference !== prior.reference || data.amount !== prior.amountMinor || data.currency !== prior.currency ||
              data.metadata?.purpose !== "barkalmo_subscription" || data.metadata?.account_id !== accountId ||
              data.metadata?.subscription_id !== subscriptionId || data.metadata?.plan_id !== planId ||
              data.metadata?.interval !== interval) {
            fail("PAYMENT_RECOVERY_MISMATCH", "The existing Paystack transaction does not match this subscription.");
          }
          if (providerState === "success") {
            const paidAt = new Date(data.paid_at || data.transaction_date);
            if (!Number.isFinite(paidAt.getTime())) fail("PAYSTACK_PAYMENT_TIMESTAMP_INVALID", "Paystack did not return a valid payment timestamp.");
            return Object.freeze({ reference: prior.reference, authorizationUrl: null, accessCode: null, reused: true, paymentDetected: true });
          }
        } catch (error) {
          if (error?.code !== "PAYSTACK_TRANSACTION_NOT_FOUND") throw error;
          providerState = "not_found";
        }
        if (["failed", "abandoned", "not_found"].includes(providerState)) {
          await checkoutRepository.markInitializationFailed({ reference: prior.reference });
          return this.createCheckout({ accountId, subscriptionId, planId, interval, idempotencyKey });
        }
        if (["pending", "ongoing", "processing"].includes(providerState) &&
            text(prior.authorizationUrl) && text(prior.accessCode)) {
          return Object.freeze({ reference: prior.reference, authorizationUrl: prior.authorizationUrl, accessCode: prior.accessCode, reused: true });
        }
        fail("PAYMENT_CHECKOUT_RECOVERY_PENDING", "Paystack reports that this transaction may still be in progress. It will not be duplicated; verify the existing reference.");
      }
      const reference = reservation.reference || candidateReference;
      const data = await request("/transaction/initialize", { secretKey: centralAccount.credentials.secretKey, body: {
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
        amountMinor: quote.amountMinor, currency: quote.currency, providerAccountId: centralAccount.accountId,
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
      if (!text(checkout.providerAccountId)) fail("PAYMENT_ACCOUNT_UNLINKED", "This historical checkout has no pinned provider account and requires manual reconciliation.");
      const centralAccount = await resolveCentralPaystackAccount({currency: checkout.currency, accountId: checkout.providerAccountId});
      const data = await request("/transaction/verify/" + encodeURIComponent(safeRef), { method: "GET", secretKey: centralAccount.credentials.secretKey });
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
        providerAccountId: checkout.providerAccountId, amountMinor: checkout.amountMinor, currency: checkout.currency, providerTransactionId: data.id == null ? null : String(data.id), paidAt: paidAt.toISOString(), customerEmail: checkout.customerEmail || null, saveCardForRenewal: checkout.saveCardForRenewal === true, renewalConsentVersion: checkout.renewalConsentVersion || null, authorization: data.authorization && typeof data.authorization === "object" ? Object.freeze({ authorizationCode: data.authorization.authorization_code, reusable: data.authorization.reusable === true, channel: data.authorization.channel || null, signature: data.authorization.signature || null, cardType: data.authorization.card_type || data.authorization.brand || null, last4: data.authorization.last4 || null, expMonth: data.authorization.exp_month || null, expYear: data.authorization.exp_year || null, bank: data.authorization.bank || null, countryCode: data.authorization.country_code || null }) : null
      });
    }
  });
}
