import test from "node:test";
import assert from "node:assert/strict";

process.env.BARKALMO_INVESTOR_ACTIVITY_ENABLED = "false";
const { createInvestorPlatformDispatch } = await import("../src/investor-platform/investor-platform-http.js");

const blocked = [
  ["investor-public-opportunities", "GET", false],
  ["investor-applications", "POST", true],
  ["investor-issuer-opportunities", "POST", true],
  ["investor-loan-requests", "POST", true],
  ["investor-loan-offers", "PATCH", true],
  ["investor-loan-agreements", "PATCH", true],
  ["investor-contribution-evidence", "POST", true],
  ["investor-admin-loan-offers", "POST", true],
  ["investor-admin-loan-agreements", "POST", true]
];

test("public investment, contribution and new loan actions fail closed", async () => {
  let databaseCalls = 0;
  const dispatch = createInvestorPlatformDispatch({
    pool: { query: async () => { databaseCalls += 1; return { rows: [] }; } },
    resolveAccess: async () => ({ capabilities: ["admin:products:manage"], roles: [{ key: "super-admin" }] })
  });
  for (const [id, method, authenticated] of blocked) {
    const response = await dispatch(
      { id },
      { method, identity: authenticated ? { subject: "test-account" } : undefined, requestId: "activity-gate-test", body: new TextEncoder().encode("{}") }
    );
    assert.equal(response.status, 503, id + " must remain paused");
    const payload = await response.json();
    assert.equal(payload.error.code, "INVESTOR_ACTIVITY_PAUSED");
  }
  assert.equal(databaseCalls, 0, "blocked actions must not reach the database");
});

test("existing investor account reads remain available while activity is paused", async () => {
  const dispatch = createInvestorPlatformDispatch({
    pool: { query: async () => ({ rows: [] }) },
    resolveAccess: async () => ({})
  });
  const response = await dispatch(
    { id: "investor-loan-requests" },
    { method: "GET", identity: { subject: "test-account" }, requestId: "activity-read-test" }
  );
  assert.equal(response.status, 200);
});

test("existing loan repayment evidence is not blocked by the new-activity gate", async () => {
  let queried = false;
  const dispatch = createInvestorPlatformDispatch({
    pool: { query: async () => { queried = true; return { rows: [] }; } },
    resolveAccess: async () => ({})
  });
  const response = await dispatch(
    { id: "investor-repayment-evidence" },
    { method: "POST", identity: { subject: "test-account" }, requestId: "repayment-service-test", body: new TextEncoder().encode(JSON.stringify({ loanId: "11111111-1111-4111-8111-111111111111" })) }
  );
  assert.equal(response.status, 404);
  assert.equal(queried, true);
});
