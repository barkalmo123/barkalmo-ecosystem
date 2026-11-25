import test from "node:test";
import assert from "node:assert/strict";
import { createUsageMeteringService } from "../src/billing/usage-metering.js";

function setup({ plan = { status: "active", version: "v1", plan: { id: "free" } }, reserveResult = { status: "reserved", reservationId: "res-1" } } = {}) {
  const calls = [];
  const service = createUsageMeteringService({
    entitlementRepository: {
      getEffectivePlan: async args => { calls.push({ plan: args }); return plan; }
    },
    reservationRepository: {
      reserveAtomically: async args => { calls.push({ reserve: args }); return reserveResult; },
      commit: async args => { calls.push({ commit: args }); return true; },
      release: async args => { calls.push({ release: args }); return true; }
    },
    clock: () => new Date("2026-11-25T00:00:00.000Z")
  });
  return { service, calls };
}

const request = {
  accountId: "acct-1", productId: "website-builder",
  feature: "ai-generation", units: 2, idempotencyKey: "request-12345678"
};

test("reserves usage against server-loaded active plan", async () => {
  const { service, calls } = setup();
  const result = await service.reserve(request);
  assert.equal(result.allowed, true);
  assert.equal(result.reservationId, "res-1");
  assert.equal(calls[0].plan.accountId, "acct-1");
  assert.equal(calls[1].reserve.planVersion, "v1");
  assert.equal(calls[1].reserve.units, 2);
});

test("denies quota and feature decisions returned by atomic repository", async () => {
  const quota = setup({ reserveResult: { status: "quota_exceeded", limit: 10, used: 9, remaining: 1 } });
  assert.deepEqual(await quota.service.reserve(request), {
    allowed: false, reason: "QUOTA_EXCEEDED", limit: 10, used: 9, remaining: 1
  });
  const feature = setup({ reserveResult: { status: "feature_not_included" } });
  assert.deepEqual(await feature.service.reserve(request), { allowed: false, reason: "FEATURE_NOT_INCLUDED" });
});

test("rejects missing or inactive effective plan before reservation", async () => {
  for (const plan of [null, { status: "suspended", plan: { id: "free" } }]) {
    const { service, calls } = setup({ plan });
    await assert.rejects(service.reserve(request), { code: "ENTITLEMENT_UNAVAILABLE" });
    assert.equal(calls.some(x => x.reserve), false);
  }
});

test("requires a durable reservation result and idempotent replay identity", async () => {
  const { service, calls } = setup({ reserveResult: { status: "replayed", reservationId: "res-existing" } });
  const result = await service.reserve(request);
  assert.equal(result.replayed, true);
  assert.equal(result.reservationId, "res-existing");
  assert.equal(calls[1].reserve.idempotencyKey, request.idempotencyKey);
});

test("commits and releases account-scoped reservations", async () => {
  const { service, calls } = setup();
  assert.deepEqual(await service.commit({ accountId: "acct-1", reservationId: "res-1", outcomeId: "job-1" }), { committed: true });
  assert.deepEqual(await service.release({ accountId: "acct-1", reservationId: "res-1", reason: "user cancelled" }), { released: true });
  assert.equal(calls[2].commit.accountId, "acct-1");
  assert.equal(calls[3].release.accountId, "acct-1");
});

test("rejects invalid units and missing idempotency key", async () => {
  const { service } = setup();
  await assert.rejects(service.reserve({ ...request, units: 0 }), { code: "INVALID_METERING_REQUEST" });
  await assert.rejects(service.reserve({ ...request, idempotencyKey: "" }), { code: "INVALID_METERING_REQUEST" });
});

test("fails closed when the atomic reservation store is unavailable", async () => {
  const service = createUsageMeteringService({
    entitlementRepository: { getEffectivePlan: async () => ({ status: "active", plan: {} }) },
    reservationRepository: {
      reserveAtomically: async () => { throw new Error("storage unavailable"); },
      commit: async () => true, release: async () => true
    }
  });
  await assert.rejects(service.reserve(request), /storage unavailable/);
});
