import { normalizeHostname } from "./hostname.js";

/**
 * Purchase orchestration. The caller must obtain a current provider quote,
 * obtain explicit customer confirmation and verify payment server-side.
 * This function never trusts a browser redirect as proof of payment.
 */
export async function registerQuotedDomain({
  accountId,
  projectId,
  hostname,
  termYears,
  quote,
  customerConfirmed,
  verifyPayment,
  registrar,
  recordPendingRegistration
} = {}) {
  if (!accountId || !projectId) throw new TypeError("accountId and projectId are required.");
  const normalized = normalizeHostname(hostname);
  if (!Number.isInteger(termYears) || termYears < 1 || termYears > 10) {
    throw new TypeError("termYears must be an integer between 1 and 10.");
  }
  if (customerConfirmed !== true) return { status: "confirmation-required" };
  if (!quote || quote.hostname !== normalized || quote.termYears !== termYears ||
      typeof quote.quoteId !== "string" || !quote.quoteId ||
      !Number.isInteger(quote.amountMinor) || quote.amountMinor < 0 ||
      typeof quote.currency !== "string" || !/^[A-Z]{3}$/.test(quote.currency) ||
      !Number.isFinite(Date.parse(quote.expiresAt)) || Date.parse(quote.expiresAt) <= Date.now()) {
    throw new TypeError("A valid, unexpired quote for this domain and term is required.");
  }
  if (typeof verifyPayment !== "function" || typeof registrar?.registerDomain !== "function" ||
      typeof recordPendingRegistration !== "function") {
    throw new TypeError("Payment verification, registrar and persistence adapters are required.");
  }

  const payment = await verifyPayment({
    accountId,
    quoteId: quote.quoteId,
    expectedAmountMinor: quote.amountMinor,
    expectedCurrency: quote.currency
  });
  if (!payment || payment.status !== "verified" || payment.quoteId !== quote.quoteId ||
      payment.amountMinor !== quote.amountMinor || payment.currency !== quote.currency) {
    return { status: "payment-not-verified" };
  }

  const pending = await recordPendingRegistration({
    accountId,
    projectId,
    hostname: normalized,
    termYears,
    quoteId: quote.quoteId,
    paymentReference: payment.reference
  });
  const providerResult = await registrar.registerDomain({
    hostname: normalized,
    termYears,
    registrantAccountId: accountId,
    idempotencyKey: quote.quoteId
  });

  return {
    status: providerResult?.status === "registered" ? "registered" : "provider-pending",
    hostname: normalized,
    pendingRecordId: pending?.id ?? null,
    providerReference: providerResult?.providerReference ?? null
  };
}