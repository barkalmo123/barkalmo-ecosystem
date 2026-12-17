/**
 * Scheduled reconciliation for stale Barkalmo AI Paystack checkout reservations.
 * It only verifies existing provider references; it never initializes or charges a transaction.
 */
export function createSubscriptionCheckoutReconciler({
  checkoutRepository, checkoutAdapter, subscriptionService, onVerifiedPayment = async () => {},
  clock = () => new Date(), staleAfterMs = 5 * 60 * 1000, batchSize = 25
} = {}) {
  if (!checkoutRepository || typeof checkoutRepository.listStale !== "function" ||
      typeof checkoutRepository.markInitializationFailed !== "function" ||
      typeof checkoutRepository.markReconciliationPending !== "function" ||
      typeof checkoutRepository.recordVerified !== "function") {
    throw new TypeError("A stale-checkout repository is required.");
  }
  if (typeof checkoutAdapter?.verifyCheckout !== "function" ||
      typeof subscriptionService?.applyVerifiedPayment !== "function") {
    throw new TypeError("Checkout verification and subscription application adapters are required.");
  }
  if (!Number.isSafeInteger(staleAfterMs) || staleAfterMs < 60_000 || staleAfterMs > 86_400_000) {
    throw new TypeError("staleAfterMs must be between one minute and one day.");
  }
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new TypeError("batchSize must be between 1 and 100.");
  }

  return Object.freeze({
    async runOnce({ limit = batchSize } = {}) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new TypeError("limit must be between 1 and 100.");
      }
      const now = clock();
      if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
        throw new TypeError("clock must return a valid Date.");
      }
      const olderThan = new Date(now.getTime() - staleAfterMs).toISOString();
      const rows = await checkoutRepository.listStale({ olderThan, limit });
      let verified = 0, retired = 0, pending = 0, failed = 0;
      for (const checkout of rows || []) {
        try {
          const result = await checkoutAdapter.verifyCheckout({
            reference: checkout.reference,
            accountId: checkout.accountId,
            subscriptionId: checkout.subscriptionId
          });
          if (result.verified) {
            const applied = await subscriptionService.applyVerifiedPayment({
              accountId: checkout.accountId,
              subscriptionId: checkout.subscriptionId,
              providerReference: result.reference,
              paidAt: result.paidAt
            });
            if (!applied) throw Object.assign(new Error("Verified payment could not be applied."), { code: "SUBSCRIPTION_PAYMENT_APPLY_FAILED" });
            try {
              await onVerifiedPayment(result);
            } catch {
              // Keep the reservation retryable: this callback also persists optional
              // reusable-card authorization and renewal consent after payment.
              await checkoutRepository.markReconciliationPending({ reference: checkout.reference });
              pending++;
              continue;
            }
            await checkoutRepository.recordVerified({
              reference: result.reference,
              paidAt: result.paidAt,
              providerTransactionId: result.providerTransactionId || null
            });
            verified++;
          } else if (["failed", "abandoned"].includes(result.status)) {
            await checkoutRepository.markInitializationFailed({ reference: checkout.reference });
            retired++;
          } else {
            await checkoutRepository.markReconciliationPending({ reference: checkout.reference });
            pending++;
          }
        } catch (error) {
          if (error?.code === "PAYSTACK_TRANSACTION_NOT_FOUND") {
            try {
              await checkoutRepository.markInitializationFailed({ reference: checkout.reference });
              retired++;
            } catch {
              failed++;
            }
          } else {
            failed++;
          }
        }
      }
      return Object.freeze({ checked: (rows || []).length, verified, retired, pending, failed });
    }
  });
}
