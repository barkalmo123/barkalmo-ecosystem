import test from "node:test";
import assert from "node:assert/strict";
import { evaluateServiceAccess, SERVICE_ACCESS_OVERRIDE_PERMISSION } from "../src/services/service-access.js";

const base = { accountId: "acct-1", serviceId: "data-report", now: "2026-11-25T10:00:00Z" };

test("unpaid customers can inspect only a protected preview", () => {
  const result = evaluateServiceAccess({ ...base, action: "preview", paymentStatus: "unpaid" });
  assert.equal(result.allowed, true);
  assert.equal(result.mode, "protected-preview");
  assert.equal(result.watermark, true);
  assert.equal(result.disableDownload, true);
});
test("confirmed payment unlocks download and export when access is in time", () => {
  for (const action of ["download", "export", "final-delivery", "screenshot-quality"]) {
    assert.equal(evaluateServiceAccess({ ...base, action, paymentStatus: "paid",
      accessStartsAt: "2026-11-25T09:00:00Z", accessEndsAt: "2026-11-26T09:00:00Z" }).allowed, true);
  }
});
test("paid services with no end date do not expire automatically", () => {
  const result = evaluateServiceAccess({ ...base, action: "download", paymentStatus: "paid" });
  assert.equal(result.allowed, true);
  assert.equal(result.accessEndsAt, null);
});
test("time-limited access is denied before start and after expiry", () => {
  assert.equal(evaluateServiceAccess({ ...base, action: "download", paymentStatus: "paid",
    accessStartsAt: "2026-11-26T10:00:00Z" }).reason, "ACCESS_NOT_STARTED");
  assert.equal(evaluateServiceAccess({ ...base, action: "download", paymentStatus: "paid",
    accessEndsAt: "2026-11-25T09:00:00Z" }).reason, "ACCESS_EXPIRED");
});
test("authorized, scoped authority override can grant access without payment", () => {
  const override = { enabled: true, authorityVerified: true,
    permissions: [SERVICE_ACCESS_OVERRIDE_PERMISSION], accountId: "acct-1",
    serviceId: "data-report", authorityId: "admin-7",
    reason: "Approved complimentary delivery", expiresAt: null };
  assert.equal(evaluateServiceAccess({ ...base, action: "download", override }).allowed, true);
});
test("unverified or wrongly scoped authority cannot bypass payment", () => {
  const override = { enabled: true, authorityVerified: false,
    permissions: [SERVICE_ACCESS_OVERRIDE_PERMISSION], accountId: "acct-1",
    serviceId: "data-report", authorityId: "admin-7", reason: "Approved complimentary delivery" };
  assert.equal(evaluateServiceAccess({ ...base, action: "download", override }).reason, "PAYMENT_REQUIRED");
});
test("rejects invalid access windows and actions", () => {
  assert.throws(() => evaluateServiceAccess({ ...base, action: "download",
    accessStartsAt: "2026-11-26", accessEndsAt: "2026-11-25" }), TypeError);
  assert.throws(() => evaluateServiceAccess({ ...base, action: "print" }), TypeError);
});
