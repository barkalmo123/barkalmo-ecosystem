/**
 * Account-scoped Paystack checkout return verification.
 * The browser callback reference is only a lookup key; payment is verified server-to-server.
 */
export function createSubscriptionCheckoutReturnVerifier({
  checkoutRepository, checkoutAdapter, subscriptionService, onVerifiedPayment = async () => {}
} = {}) {
  if (typeof checkoutRepository?.getByReference !== "function" ||
      typeof checkoutRepository?.recordVerified !== "function") {
    throw new TypeError("A checkout repository is required.");
  }
  if (typeof checkoutAdapter?.verifyCheckout !== "function" ||
      typeof subscriptionService?.applyVerifiedPayment !== "function") {
    throw new TypeError("Checkout verification and subscription activation adapters are required.");
  }
  return Object.freeze({
    async verify({ accountId, reference, subscriptionId = null }) {
      if (typeof accountId !== "string" || !accountId.trim() ||
          typeof reference !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(reference) ||
          (subscriptionId !== null && (typeof subscriptionId !== "string" || !subscriptionId.trim()))) {
        throw Object.assign(new TypeError("A valid authenticated account and checkout reference are required."), { code: "INVALID_VERIFICATION_REQUEST" });
      }
      const checkout = await checkoutRepository.getByReference({ reference });
      if (!checkout || checkout.accountId !== accountId ||
          (subscriptionId !== null && checkout.subscriptionId !== subscriptionId)) {
        throw Object.assign(new Error("The checkout does not belong to this account."), { code: "SUBSCRIPTION_CHECKOUT_NOT_FOUND" });
      }
      const verified = await checkoutAdapter.verifyCheckout({
        reference, accountId, subscriptionId: checkout.subscriptionId
      });
      if (!verified.verified) return Object.freeze({ verified: false, status: verified.status || "unverified" });
      if (verified.reference !== reference || verified.accountId !== accountId ||
          verified.subscriptionId !== checkout.subscriptionId ||
          verified.planId !== checkout.planId || verified.interval !== checkout.interval ||
          verified.amountMinor !== checkout.amountMinor || verified.currency !== checkout.currency) {
        throw Object.assign(new Error("Verified payment does not match the reserved checkout."), { code: "SUBSCRIPTION_CHECKOUT_MISMATCH" });
      }
      const subscription = await subscriptionService.applyVerifiedPayment({
        accountId, subscriptionId: checkout.subscriptionId,
        providerReference: reference, paidAt: verified.paidAt
      });
      if (!subscription) throw Object.assign(new Error("Verified payment could not be applied to the subscription."), { code: "SUBSCRIPTION_PAYMENT_APPLY_FAILED" });
      await checkoutRepository.recordVerified({
        reference, paidAt: verified.paidAt,
        providerTransactionId: verified.providerTransactionId || null
      });
      let autoRenewal = { status: "not_enabled" };
      try { autoRenewal = await onVerifiedPayment(verified) || autoRenewal; }
      catch { autoRenewal = { status: "pending_storage" }; }
      return Object.freeze({ verified: true, subscription, autoRenewal });
    }
  });
}
